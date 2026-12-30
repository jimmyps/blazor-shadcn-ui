import {test} from 'node:test';
import assert from 'node:assert/strict';
import {chromium,webkit} from 'playwright';

const base=process.env.NEOUI_DEMO_URL || 'http://127.0.0.1:5179';
const wk=process.env.NEOUI_WEBKIT==='1';

async function visit(demo,run) {
    const browser=wk ? await webkit.launch({executablePath:webkit.executablePath()}) : await chromium.launch({
        executablePath:process.env.CHROMIUM || undefined,args:['--enable-unsafe-swiftshader']
    });
    try {
        const page=await browser.newPage({viewport:{width:1350,height:890}});
        const errors=[];
        page.on('pageerror',e=>errors.push(e.message));
        page.on('console',m=>{if (/Unhandled exception|Failed to compute position/i.test(m.text())) errors.push(m.text());});
        await page.route('https://**/*',r=>r.abort());
        await page.goto(new URL('/experiments/neoui?demo='+demo,base).href);
        const scene=page.locator('.studio-scene');
        const button=name=>page.getByRole('button',{name,exact:true});
        const input=key=>page.locator('#studio-'+key);
        await scene.locator('.neo-glass-surface').first().waitFor({timeout:60000});
        page.setDefaultTimeout(10000);
        await run({page,scene,button,input});
        assert.deepEqual(errors,[]);
    } finally { await browser.close(); }
}

test('Tooltip, HoverCard and Toast inherit independent opacity and frost across palettes',()=>
    visit('compact',async ({page,scene,button,input})=>{
        const hint=page.locator('[data-neo-hint=tooltip][data-state=open]');
        const card=page.locator('[data-neo-hint=hovercard][data-state=open]');
        const toast=scene.locator('[data-neo-toast]');
        const optics=el=>el.locator('neo-material-face').evaluate(face=>{
            const style=getComputedStyle(face);
            return ['--glass-tint','--neo-liquid-frost','--neo-liquid-rim-width']
                .map(name=>style.getPropertyValue(name).trim());
        });
        await input('tooltip-tint').fill('76');
        await button('Save print').click();
        await toast.locator('.neo-glass-surface').waitFor();
        assert.deepEqual(await optics(toast),['82%','10px','8px']);
        await scene.locator('.studio-row button').first().focus();
        await hint.locator('.neo-glass-surface').waitFor();
        assert.deepEqual(await optics(hint),['76%','7px','5px']);
        await page.keyboard.press('Escape');
        await hint.waitFor({state:'detached'});
        await button('Dark').click();
        await button('HoverCard').click();
        await input('hovercard-frost').fill('12');
        await button('Northlight Prints').hover();
        await card.locator('.neo-glass-surface').waitFor();
        assert.deepEqual(await optics(card),['80%','12px','8px']);
        assert.equal(await card.locator('neo-material-face').getAttribute('data-palette'),'dark');
        await page.keyboard.press('Escape');
        await card.waitFor({state:'detached'});
        await button('Toast').click();
        await input('toast-tint').fill('91');
        assert.deepEqual(await optics(toast),['91%','10px','8px']);
        await button('Undo').click();
        await toast.waitFor({state:'detached'});
        await button('Light').click();
        await button('Tooltip').click();
        assert.equal(await input('tooltip-tint').inputValue(),'76');
    }));

test('Liquid form pickers and editors share resting glass and field settings',()=>
    visit('forms',async ({page,scene,button,input})=>{
        const faces=scene.locator('.studio-form-fields :is([data-neo-popup=Liquid],[data-neo-chrome=editor]) > neo-material-face');
        const check=async expected=>{
            const styles=await faces.evaluateAll(els=>els.map(el=>{
                const css=getComputedStyle(el);
                return [css.borderTopLeftRadius,...['--glass-tint','--neo-liquid-tint-contrast','--neo-liquid-frost','--field-shade','--button-neutral-shade']
                    .map(key=>css.getPropertyValue(key).trim())];
            }));
            assert.deepEqual(styles,Array(5).fill([...expected,'']));
        };
        await button('Mist').click();
        await check(['14px','35%','90%','4px','6%']);
        await button('Dark').click();
        await check(['14px','36%','75%','2px','']);
        await button('Light').click();
        await page.locator('.studio-section > summary').filter({hasText:'Field shape'}).click();
        await input('editor-radius').fill('10');
        await page.locator('.studio-section > summary').filter({hasText:'Surface'}).click();
        await input('field-tint-contrast').fill('28');
        await input('field-shade').fill('8');
        await check(['10px','35%','28%','4px','8%']);
        assert.match(await page.getByLabel('Theme CSS').inputValue(),/--neo-liquid-field-shade: 8%;/);
    }));

test('Liquid pickers share the open inset and TagInput returns to editor focus on Escape',()=>
    visit('forms',async ({page,scene,button})=>{
        const triggers=scene.locator('[data-neo-popup]');
        const panel=page.locator('[data-neo-chrome=panel][data-state=open]');
        const opacity=async (locator,value)=>page.waitForFunction(({el,value})=>
            Number(getComputedStyle(el,'::after').opacity)===value,
            {el:await locator.elementHandle(),value});
        for (const picker of await triggers.all()) {
            const face=picker.locator('neo-material-face[data-recessed]');
            await face.waitFor();
            await picker.scrollIntoViewIfNeeded();
            const before=await picker.boundingBox();
            await picker.click();
            await panel.waitFor();
            await opacity(face,.52);
            assert.equal(await picker.evaluate(el=>getComputedStyle(el).boxShadow),'none');
            assert.deepEqual(await picker.boundingBox(),before);
            await page.keyboard.press('Escape');
            await opacity(face,0);
        }
        const tags=scene.getByRole('textbox',{name:'Tags'});
        const chrome=scene.locator('[data-neo-editor]:has(> input[aria-label=Tags]) + [data-neo-chrome=editor]');
        const focus=chrome.locator('neo-material-face');
        for (const mode of ['Light','Dark']) {
            if (mode==='Dark') {
                await button(mode).click();
                await page.emulateMedia({reducedMotion:'reduce'});
            }
            await tags.click();
            await opacity(focus,1);
            await opacity(chrome,0);
            await tags.fill('sun');
            await page.getByRole('option',{name:'Sunset'}).waitFor();
            await opacity(chrome,.52);
            await opacity(focus,0);
            assert.equal(await tags.evaluate(el=>el===document.activeElement),true);
            if (mode==='Dark') assert.equal(await chrome.evaluate(el=>getComputedStyle(el).scale),'none');
            await tags.press('Escape');
            await opacity(chrome,0);
            await opacity(focus,1);
            assert.equal(await tags.inputValue(),'sun');
            await tags.fill('');
        }
    }));

test('Embedded badge mixes follow the theme and stay independent in light mode',()=>
    visit('forms',async ({page,scene,button,input})=>{
        const tag=scene.getByText('Landscape',{exact:true});
        const size=scene.getByText('A4',{exact:true});
        // Compare painted colors, including browser-specific serialization and transitions.
        const check=async (locator,ink,border)=>page.waitForFunction(({badge,ink,border})=>{
            const actual=getComputedStyle(badge);
            const probe=document.createElement('span');
            const mix=n=>'color-mix(in srgb,transparent,var(--foreground) '+n+'%)';
            probe.style.backgroundColor=ink==null?'var(--secondary)':mix(ink);
            probe.style.boxShadow=ink==null?'none':'inset 0 0 0 1px '+mix(border);
            badge.append(probe);
            const expected=getComputedStyle(probe);
            const matches=actual.backgroundColor===expected.backgroundColor && actual.boxShadow===expected.boxShadow;
            probe.remove();
            return matches;
        },{badge:await locator.elementHandle(),ink,border});
        await check(tag,8,6);
        await check(size,8,6);
        await input('tag-badge-ink').fill('18');
        await input('multiselect-badge-border').fill('14');
        await check(tag,18,6);
        await check(size,8,14);
        await scene.evaluate(el=>el.style.setProperty('--foreground','#723580'));
        await check(tag,18,6);
        await check(size,8,14);
        const css=await page.getByLabel('Theme CSS').inputValue();
        assert.match(css,/--neo-liquid-tag-badge-ink: 18%/);
        assert.match(css,/--neo-liquid-multiselect-badge-border: 14%/);
        await button('Dark').click();
        assert.equal(await input('tag-badge-ink').count(),0);
        await check(tag,null);
        await check(size,null);
        await button('Light').click();
        await check(tag,18,6);
        await button('Reset').click();
        await check(tag,8,6);
        await check(size,8,6);
    }));

test('Compound controls share faces and retain edits across material changes',()=>
    visit('forms',async ({page,scene,button})=>{
        const panel=page.locator('[data-neo-chrome=panel][data-state=open]');
        const pickers=scene.locator('[data-neo-popup]');
        const editors=scene.locator('[data-neo-chrome=editor]');
        assert.equal(await editors.count(),2);
        assert.equal(await pickers.count(),3);
        await pickers.first().click();
        await panel.getByText('Coastal series',{exact:true}).click();
        await panel.waitFor({state:'detached'});
        assert.match(await pickers.first().innerText(),/Coastal series/);
        await pickers.nth(1).click();
        await panel.getByText('A3',{exact:true}).click();
        await panel.locator('input').press('Escape');
        await panel.waitFor({state:'detached'});
        assert.match(await pickers.nth(1).innerText(),/A3/);
        await button('Remove A3').click();
        assert.doesNotMatch(await pickers.nth(1).innerText(),/A3/);
        await pickers.last().click();
        await panel.locator('[data-neo-calendar-month]').waitFor();
        assert.equal(await panel.locator('neo-material-face').count(),1);
        const day=panel.locator('[data-neo-calendar-day]:not([aria-selected=true])').nth(10);
        const date=await day.getAttribute('data-neo-calendar-day');
        await day.click();
        await panel.waitFor({state:'detached'});
        const calendar=scene.locator('.studio-calendar');
        await calendar.locator('[data-neo-calendar-day="'+date+'"][aria-selected]').waitFor();
        assert.equal(await calendar.locator('neo-material-face').count(),1);
        const link=scene.getByLabel('Product link');
        await link.fill('shop.example');
        const tags=scene.locator('input[aria-label="Tags"]');
        await tags.fill('Coast');
        await tags.press('Enter');
        await scene.getByText('Coast',{exact:true}).first().waitFor();
        await button('Dark').click();
        await button('Classic').click();
        assert.equal(await editors.count(),0);
        await button('Liquid').click();
        assert.equal(await editors.count(),2);
        assert.equal(await link.inputValue(),'shop.example');
        assert.match(await pickers.first().innerText(),/Coastal series/);
        await page.setViewportSize({width:390,height:844});
        assert.ok(await scene.locator('.studio-form-scroll').evaluate(el=>el.scrollWidth<=el.clientWidth+1));
    }));

test('Opt-in Select and menu indicators follow the row without obscuring labels',()=>
    visit('overlays',async ({page,scene,button})=>{
        const follows=async row=>{
            await row.waitFor();
            await page.waitForFunction(item=>{
                const indicator=item.closest('[data-neo-chrome=panel]').querySelector('[data-selection-indicator]');
                const a=item.getBoundingClientRect(), b=indicator.getBoundingClientRect();
                return getComputedStyle(indicator).opacity==='1' &&
                    Math.abs(a.y-b.y)<1.5 && Math.abs(a.height-b.height)<1.5 &&
                    Math.abs(a.x-b.x)<1.5 && Math.abs(a.width-b.width)<1.5;
            },await row.elementHandle());
            assert.ok(await row.evaluate(el=>{
                const rect=el.getBoundingClientRect();
                return el.contains(document.elementFromPoint(rect.x+rect.width/2,rect.y+rect.height/2));
            }));
        };
        await scene.getByLabel('Location',{exact:true}).click();
        const list=page.getByRole('listbox');
        await follows(list.getByRole('option',{name:'East Pier'}));
        await page.keyboard.press('ArrowDown');
        await follows(list.getByRole('option',{name:'High Point'}));
        await list.getByRole('option',{name:'Pine Lake'}).hover();
        await follows(list.getByRole('option',{name:'Pine Lake'}));
        await page.keyboard.press('ArrowUp');
        await follows(list.getByRole('option',{name:'High Point'}));
        await page.keyboard.press('Escape');
        await button('Dark').click();
        await button('Actions').click();
        const item=page.getByRole('menuitem',{name:'Next location'});
        await item.hover();
        await follows(item);
        await page.keyboard.press('ArrowUp');
        await follows(page.getByRole('menuitem',{name:'Bookmark'}));
        await page.keyboard.press('Escape');
        await page.emulateMedia({reducedMotion:'reduce'});
        await button('Actions').click();
        await item.hover();
        await follows(item);
        assert.equal(await page.getByRole('menu').locator('[data-selection-indicator]')
            .evaluate(el=>getComputedStyle(el).transitionDuration),'0s');
    }));

test('Liquid DataTable searches, sorts and pages without creating row lenses',()=>
    visit('table',async ({page,scene,button})=>{
        const table=scene.getByRole('table',{name:'Print orders'});
        const rows=table.locator('tbody tr');
        const first=rows.first().locator('td').first();
        const pager=scene.locator('[data-neo-pagination=Liquid]');
        const liquidTable=scene.locator('[data-neo-table=Liquid] [data-slot=table-container]');
        const search=scene.getByRole('textbox',{name:/search/i});
        const order=table.getByRole('columnheader',{name:'Order'});
        await liquidTable.waitFor();
        await first.filter({hasText:'1048'}).waitFor();
        assert.equal(await rows.count(),10);
        const count=await scene.locator('neo-material-face').count();
        assert.ok(count>0);
        await pager.getByRole('button',{name:/next/i}).press('Enter');
        await first.filter({hasText:'1058'}).waitFor();

        await search.fill('Quiet coast');
        await search.press('Tab');
        await first.filter({hasText:'1049'}).waitFor();
        assert.match(await pager.innerText(),/Page 1 of 5/);
        assert.ok((await rows.allTextContents()).every(text=>text.includes('Quiet coast')));
        await search.fill('');
        await search.press('Tab');
        await first.filter({hasText:'1048'}).waitFor();

        await pager.getByRole('combobox').click();
        await page.getByRole('option',{name:'100',exact:true}).click();
        await rows.nth(99).waitFor({state:'attached'});
        assert.equal(await rows.count(),100);
        assert.equal(await rows.locator('neo-material-face').count(),0);
        assert.equal(await scene.locator('neo-material-face').count(),count);
        await order.click();
        await order.click();
        await first.filter({hasText:'1284'}).waitFor();
        const compact=(await rows.first().boundingBox()).height;
        await scene.getByRole('switch',{name:'Compact rows'}).click();
        await page.waitForFunction(h=>document.querySelector('.store-table tbody tr')?.getBoundingClientRect().height>h,compact);
        await button('Dark').click();
        assert.equal(await scene.locator('neo-material-face').count(),count);
        await button('Solid').click();
        await liquidTable.waitFor({state:'detached'});
        assert.equal(await scene.locator('neo-material-face').count(),0);
        await button('Liquid').click();
        await liquidTable.waitFor();
        await pager.waitFor();
        assert.equal(await scene.locator('neo-material-face').count(),count);
        assert.equal(await first.innerText(),'1284');
        assert.equal(await rows.count(),100);
        assert.ok(!await page.evaluate(()=>performance.getEntriesByType('resource').some(e=>e.name.includes('ag-grid-community'))));
    }));

test('Liquid DataTable uses the Columns popover and mobile sort sheet',()=>
    visit('grid',async ({page,scene,button})=>{
        // Saved links to the former grid scene open the same DataTable.
        const table=scene.getByRole('table',{name:'Print orders'});
        const status=table.getByRole('columnheader',{name:'Status'});
        await status.waitFor();
        assert.equal(await scene.locator('.order-toolbar button button').count(),0);
        await scene.getByRole('button',{name:'Columns',exact:true}).click();
        const toggle=page.getByRole('checkbox',{name:'Status'});
        await toggle.click();
        await status.waitFor({state:'detached'});
        await toggle.press('Escape');
        await toggle.waitFor({state:'hidden'});
        await page.setViewportSize({width:390,height:844});
        await button('View settings').click();
        const sheet=page.getByRole('dialog');
        await sheet.getByRole('button',{name:'Print',exact:true}).click();
        await sheet.getByRole('button',{name:'Done'}).click();
        await sheet.waitFor({state:'hidden'});
        await table.locator('th[aria-sort=ascending]').filter({hasText:'Print'}).waitFor();
        assert.ok(await scene.locator('.card-workspace').evaluate(e=>e.scrollWidth<=e.clientWidth+1));
    }));

test('Liquid advanced editors share one face each and retain drafts across treatments',()=>
    visit('writing',async ({page,scene,button})=>{
        const rich=scene.locator('.ql-editor');
        const markdown=scene.getByRole('textbox',{name:'Print notes'});
        await rich.waitFor();
        const faces=scene.locator('[data-neo-editor=Liquid] + [data-neo-chrome=editor] > neo-material-face');
        assert.equal(await faces.count(),4);
        assert.equal(await scene.locator('[data-neo-editor] .neo-glass-surface').count(),0);
        await scene.getByLabel('Edition size').fill('12');
        await scene.getByLabel('Edition size').press('Tab');
        await scene.locator('output').filter({hasText:'576'}).waitFor();
        await rich.fill('Reprint on cotton paper.');
        await markdown.fill('**Signed proof**');
        await markdown.press('Tab');
        await scene.getByRole('tab',{name:'Preview'}).click();
        await scene.locator('strong').filter({hasText:'Signed proof'}).waitFor();
        await scene.getByRole('tab',{name:'Write'}).click();
        for (const treatment of ['Dark','Elevated','Liquid','Light']) {
            await button(treatment).click();
            assert.equal(await markdown.inputValue(),'**Signed proof**');
            assert.match(await rich.innerText(),/Reprint on cotton paper/);
            assert.equal(await faces.count(),treatment==='Elevated'?0:4);
        }
        await page.setViewportSize({width:390,height:844});
        assert.ok(await scene.locator('.card-workspace').evaluate(e=>e.scrollWidth<=e.clientWidth+1));
    }));

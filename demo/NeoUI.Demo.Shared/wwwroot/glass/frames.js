// One browser-frame follower per fixed picture lens. Never invokes .NET.
export function createFrameFollower(draw) {
    let active=false,frame=0;
    const tick=()=>{
        frame=0;if(!active)return;
        draw();
        if(active)frame=requestAnimationFrame(tick);
    };
    return {
        setActive(next) {
            if(next===active)return;active=next;
            if(active)frame=requestAnimationFrame(tick);
            else {cancelAnimationFrame(frame);frame=0;}
        },
        destroy(){active=false;cancelAnimationFrame(frame);frame=0;}
    };
}

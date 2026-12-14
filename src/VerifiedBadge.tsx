import type { KeyboardEvent, MouseEvent } from "react";
type Props={verified?:number|boolean;onClick?:()=>void;size?:16|20};
export default function VerifiedBadge({verified,onClick,size=16}:Props){
 if(!verified)return null;
 const activate=(event:MouseEvent<HTMLSpanElement>)=>{event.preventDefault();event.stopPropagation();onClick?.();};
 const keyActivate=(event:KeyboardEvent<HTMLSpanElement>)=>{if(event.key==="Enter"||event.key===" "){event.preventDefault();event.stopPropagation();onClick?.();}};
 return <span className={"verified-badge verified-badge-"+size} role={onClick?"button":undefined} tabIndex={onClick?0:undefined} aria-label="Verified" title="Verified" onClick={onClick?activate:undefined} onKeyDown={onClick?keyActivate:undefined}>✓</span>;
}

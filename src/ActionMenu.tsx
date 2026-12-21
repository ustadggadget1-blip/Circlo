import { useLayoutEffect, useRef, useState } from "react";
import type { ReactNode } from "react";

type MenuProps={anchor:HTMLElement|null;onClose:()=>void;children:ReactNode;className?:string;label?:string;estimatedHeight?:number};
export function ActionMenu({anchor,onClose,children,className="",label="Options",estimatedHeight=500}:MenuProps){
 const root=useRef<HTMLDivElement|null>(null),closeRef=useRef(onClose);
 const [position,setPosition]=useState<{top:number;left:number;maxHeight:number}>({top:8,left:16,maxHeight:400});
 closeRef.current=onClose;
 useLayoutEffect(()=>{
  if(!anchor)return;
  const place=()=>{
   const rect=anchor.getBoundingClientRect(),width=Math.min(300,window.innerWidth-32);
   const below=Math.max(0,window.innerHeight-rect.bottom-16),above=Math.max(0,rect.top-16);
   const contentHeight=root.current?.scrollHeight||estimatedHeight;
   const flip=below<contentHeight&&above>below;
   const available=Math.max(96,flip?above:below);
   const top=flip?Math.max(8,rect.top-Math.min(contentHeight,available)-6):Math.min(window.innerHeight-24,rect.bottom+6);
   setPosition({top,left:Math.max(16,Math.min(rect.right-width,window.innerWidth-width-16)),maxHeight:available});
  };
  place();window.addEventListener("resize",place);
  return()=>window.removeEventListener("resize",place);
 },[anchor,estimatedHeight]);
 useLayoutEffect(()=>{
  if(!anchor)return;
  const outside=(event:PointerEvent)=>{
   const target=event.target;
   if(target instanceof Node&&(root.current?.contains(target)||anchor.contains(target)))return;
   event.preventDefault();event.stopPropagation();event.stopImmediatePropagation();closeRef.current();
  };
  const scroll=(event:Event)=>{const target=event.target;if(target instanceof Node&&root.current?.contains(target))return;closeRef.current();};
  const back=()=>closeRef.current();
  const key=(event:KeyboardEvent)=>{if(event.key==="Escape"||event.key==="Backspace"){event.preventDefault();closeRef.current();}};
  window.history.pushState({...window.history.state,circloActionMenu:true},"",window.location.href);
  document.addEventListener("pointerdown",outside,true);
  window.addEventListener("scroll",scroll,true);
  window.addEventListener("popstate",back);
  document.addEventListener("keydown",key);
  return()=>{
   document.removeEventListener("pointerdown",outside,true);window.removeEventListener("scroll",scroll,true);
   window.removeEventListener("popstate",back);document.removeEventListener("keydown",key);
   if(window.history.state?.circloActionMenu)window.history.back();
  };
 },[anchor]);
 if(!anchor)return null;
 return <div ref={root} className={"action-menu "+className} style={{position:"fixed",top:position.top,left:position.left,width:"min(300px, calc(100vw - 32px))",maxHeight:position.maxHeight,overflowY:"auto",overflowX:"hidden",zIndex:1200}} role="menu" aria-label={label}>{children}</div>;
}
type ItemProps={title:string;icon?:ReactNode;description?:string;danger?:boolean;disabled?:boolean;onClick:()=>void};
export function ActionMenuItem({title,icon,description,danger=false,disabled=false,onClick}:ItemProps){
 return <button type="button" className={"action-menu-row"+(danger?" danger":"")} role="menuitem" disabled={disabled} onClick={onClick}>{icon&&<span className="action-menu-icon">{icon}</span>}<span className="action-menu-copy"><strong>{title}</strong>{description&&<small>{description}</small>}</span></button>;
}

import {useId} from "react";
import avatar from "./mia.webp";
import "./login.css";

export function MiaLogo({inline=false}:{inline?:boolean}={}){
  const brand=useId(),Tag=inline?"span":"div";
  return <Tag className="mia-logo" aria-label="MatrixIA">
      <svg viewBox="0 0 90 60" aria-hidden="true">
        <defs><linearGradient id={brand}><stop stopColor="#4311d1"/><stop offset=".52" stopColor="#386ee4"/><stop offset="1" stopColor="#38e0c1"/></linearGradient></defs>
        <path fill={`url(#${brand})`} d="M2 43L14 11Q21 -4 33 8L46 24L60 7Q73 -5 79 12L89 43Q92 60 77 57Q73 56 64 41L55 52Q46 62 36 52L24 40L17 53Q-2 65 2 43Z"/>
        <path fill="#133b97" opacity=".35" d="M46 24L33 40L24 30L24 40L36 52Q46 62 55 52L64 41Z"/>
      </svg>Matrix<span>IA</span>
    </Tag>;
}
export function MiaAvatar({caption=true,inline=false}:{caption?:boolean;inline?:boolean}){
  const id=useId(),shell=id+"shell",left=id+"left",right=id+"right",orbit=id+"orbit",skin=id+"skin",Tag=inline?"span":"div";
  return <Tag className="mia-art" aria-hidden="true">
      <svg viewBox="120 90 1030 1090" className="mia-float">
        <defs>
          <clipPath id={shell}>
            <path d="M243 505C235 373 365 213 509 161C707 94 876 196 961 359C1033 506 962 605 824 679C695 752 518 801 345 694C280 699 218 548 243 505Z"/>
            <path d="M469 894Q477 807 604 765Q799 729 798 866C787 968 676 1131 634 1131Q601 1132 552 1070Q464 954 469 894Z"/>
          </clipPath>
          <clipPath id={left}><path d="M190 867C227 803 354 766 408 809C455 853 260 962 195 893Q187 885 190 867Z"/></clipPath>
          <clipPath id={right}><path d="M846 837Q916 693 983 852Q1048 998 903 910Q840 871 846 837Z"/></clipPath>
          <linearGradient id={orbit}><stop stopColor="#54ebe6"/><stop offset=".46" stopColor="#b49aff"/><stop offset="1" stopColor="#67f6f6"/></linearGradient>
          <image id={skin} href={avatar} width="1254" height="1254"/>
        </defs>
        <g transform="rotate(-19 655 890)" fill="none" stroke={`url(#${orbit})`} strokeWidth="12">
          <ellipse cx="655" cy="890" rx="481" ry="128"/>
        </g>
        <use href={`#${skin}`} clipPath={`url(#${shell})`}/>
        <path transform="rotate(-19 655 890)" d="M174 890a481 128 0 0 0 962 0" fill="none" stroke={`url(#${orbit})`} strokeWidth="14"/>
        <g className="mia-blink" fill="#081237"><ellipse cx="593" cy="527" rx="83" ry="59"/><ellipse cx="842" cy="427" rx="78" ry="56"/></g>
        <g className="mia-left"><use href={`#${skin}`} clipPath={`url(#${left})`}/></g>
        <g className="mia-right"><use href={`#${skin}`} clipPath={`url(#${right})`}/></g>
      </svg>
      {caption&&<strong>Olá, eu sou a MIA.</strong>}
    </Tag>;
}
export function Mia(){return <><MiaLogo/><MiaAvatar/></>}

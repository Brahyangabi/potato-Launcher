'use strict';
const ESC='\x1b[', RESET=ESC+'m', codes='0123456789abcdefklmnor';
const ansi=['0;30','0;34','0;32','0;36','0;31','0;35','0;33','0;37','0;30;1','0;34;1','0;32;1','0;36;1','0;31;1','0;35;1','0;33;1','0;37;1','5','21','9','4','3',''];
function minecraftFormatting(text,{enabled=true,strip=false,keep=false}={}){
  if(keep)return text;
  const index=text.indexOf('§');if(index<0||index===text.length-1)return text;
  const useAnsi=enabled&&!strip;
  return text.replace(/§([0-9a-fklmnor])/gi,(_,c)=>useAnsi?ESC+ansi[codes.indexOf(c.toLowerCase())]+'m':'')+(useAnsi?RESET:'');
}
function highlightError(level,text,enabled=true){
  const style=({FATAL:'31;1',ERROR:'31;1',WARN:'33;1'})[level];
  return enabled&&style?ESC+style+'m'+text+RESET:text;
}
class LoggerNamePatternSelector {
  constructor(fallback,entries){this.fallback=fallback;this.rules=[];for(const [names,format] of entries)for(const name of names.split(','))this.rules.push([name,format]);}
  getFormatters(event){const name=event.loggerName;if(name==null)return this.fallback;
    return this.rules.find(([key])=>key.endsWith('.')?name.startsWith(key):name===key)?.[1]??this.fallback;}
}
module.exports={minecraftFormatting,highlightError,LoggerNamePatternSelector};

// TV screen backup for old TV browsers (18 Dec 2026: Toby's office Toshiba showed the screen but never turned
// the page, ticked the clock or snowed, as its browser can't run the Hub's app code). A plain old-style
// script goes out with the screen page. If the app hasn't started after 10 seconds it takes over: turns the
// pages (all drawn in the page, one shown), ticks the clocks, reloads every 5 minutes for fresh information
// (and day/night), and lets it snow at Christmas. No Hub imports, so tests can load it.

export type LiteOptions = { secondsPerPage: number; seasonal: string; seasonMode: string | null; seasonIntensity: string | null; today: Date };

/** How many snowflakes, or 0: only the Christmas snow, the TV's own setting and the Hub's season and amount. */
export function liteSnow(o: Pick<LiteOptions, "seasonal" | "seasonMode" | "seasonIntensity" | "today">) {
  if (o.seasonal === "off" || o.seasonMode === "off") return 0;
  const d = new Date(o.today.toLocaleString("en-US", { timeZone: "Europe/London" }));
  const m = d.getMonth() + 1, day = d.getDate();
  const christmas = o.seasonMode && o.seasonMode !== "auto" ? o.seasonMode === "christmas" : (m === 12 || (m === 1 && day <= 5));
  if (!christmas) return 0;
  const k = o.seasonIntensity === "light" ? 0.4 : o.seasonIntensity === "heavy" ? 1.6 : 1;
  return Math.round(70 * k); // fewer than the app's 120: old TVs are slow
}

export function liteScript(o: LiteOptions) {
  const secs = Math.max(5, Math.round(o.secondsPerPage) || 20);
  const flakes = liteSnow(o);
  const always = o.seasonal === "always";
  // ES3/ES5 only: var, function, no arrows, no template strings, no let/const
  return `(function(){
var SECS=${secs},FLAKES=${flakes},ALWAYS=${always ? "true" : "false"},timers=[];
var DAYS=["Sunday","Monday","Tuesday","Wednesday","Thursday","Friday","Saturday"];
var MONTHS=["January","February","March","April","May","June","July","August","September","October","November","December"];
function all(s){return document.querySelectorAll(s);}
function live(){if(window.__tvLive){for(var t=0;t<timers.length;t++){clearInterval(timers[t]);}timers=[];return true;}return false;}
function pad(n){return n<10?"0"+n:""+n;}
function each(list,f){for(var j=0;j<list.length;j++){f(list[j],j);}}
function tick(){if(live())return;var d=new Date();
each(all("[data-tvtime]"),function(e){e.innerHTML=pad(d.getHours())+":"+pad(d.getMinutes());});
each(all("[data-tvdate]"),function(e){e.innerHTML=DAYS[d.getDay()]+", "+d.getDate()+" "+MONTHS[d.getMonth()]+" "+d.getFullYear();});}
function run(){
if(live())return;
var pages=all("[data-tvpage]"),dots=all("[data-tvdot]"),label=all("[data-tvlabel]")[0],corner=all("[data-tvcorner]")[0],i=0;
function show(n){
each(pages,function(p,k){p.style.display=k===n?"":"none";});
each(dots,function(e,k){e.style.background=k===n?"#fff":"rgba(255,255,255,0.25)";});
if(label&&pages[n]){label.innerHTML="";label.appendChild(document.createTextNode(pages[n].getAttribute("data-tvname")||""));}
if(corner&&pages[n]){corner.style.display=pages[n].getAttribute("data-tvpage")==="welcome"?"none":"";}
try{sessionStorage.setItem("tv-lite-page",""+n);}catch(e){}}
if(pages.length){try{var was=parseInt(sessionStorage.getItem("tv-lite-page"),10);if(was>=0){i=(was+1)%pages.length;}}catch(e){}show(i);}
if(pages.length>1){timers.push(setInterval(function(){if(live())return;i=(i+1)%pages.length;show(i);},SECS*1000));}
tick();timers.push(setInterval(tick,1000));
setTimeout(function(){if(!window.__tvLive){location.reload();}},5*60*1000);
if(FLAKES&&pages.length){snow();}}
function snow(){
var go=ALWAYS;
if(!go){try{var last=parseInt(sessionStorage.getItem("tv-lite-snow")||"0",10),now=new Date().getTime();if(now-last>=15*60*1000){go=true;sessionStorage.setItem("tv-lite-snow",""+now);}}catch(e){go=true;}}
if(!go)return;
var c=document.createElement("canvas");if(!c.getContext)return;
c.style.position="fixed";c.style.top="0";c.style.left="0";c.style.width="100%";c.style.height="100%";c.style.pointerEvents="none";c.style.zIndex="9999";
document.body.appendChild(c);var x=c.getContext("2d"),W=0,H=0,f=[],stopAt=ALWAYS?0:new Date().getTime()+10000;
function size(){W=c.width=window.innerWidth;H=c.height=window.innerHeight;}size();
for(var k=0;k<FLAKES;k++){f.push({x:Math.random()*W,y:Math.random()*H,r:1+Math.random()*3,s:0.5+Math.random()*1.5,w:Math.random()*6.28});}
var step=window.requestAnimationFrame||function(cb){return setTimeout(cb,40);};
function draw(){
if(window.__tvLive||(stopAt&&new Date().getTime()>stopAt)){if(c.parentNode){c.parentNode.removeChild(c);}return;}
x.clearRect(0,0,W,H);x.fillStyle="rgba(255,255,255,0.85)";x.beginPath();
for(var n=0;n<f.length;n++){var p=f[n];p.y+=p.s;p.w+=0.02;p.x+=Math.sin(p.w)*0.6;if(p.y>H){p.y=-5;p.x=Math.random()*W;}x.moveTo(p.x,p.y);x.arc(p.x,p.y,p.r,0,6.28);}
x.fill();step(draw);}
draw();}
setTimeout(run,10000);
})();`;
}

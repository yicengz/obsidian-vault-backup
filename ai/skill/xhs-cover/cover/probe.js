const puppeteer=require('puppeteer-core');const fs=require('fs');
(async()=>{const b=await puppeteer.launch({executablePath:process.env.YOUMIND_CHROME_BIN,headless:true,args:['--no-sandbox']});
try{const p=await b.newPage();
const data='data:image/png;base64,'+fs.readFileSync(__dirname+'/master.png').toString('base64');
const r=await p.evaluate(async(data)=>{const im=new Image();im.src=data;await im.decode();const c=document.createElement('canvas');c.width=im.width;c.height=im.height;const x=c.getContext('2d');x.drawImage(im,0,0);
const d=x.getImageData(0,0,c.width,c.height).data;const W=c.width;
let red={x0:1e9,y0:1e9,x1:0,y1:0},dark={x0:1e9,y0:1e9,x1:0,y1:0};
for(let y=1500;y<c.height;y++)for(let X=0;X<860;X++){const i=(y*W+X)*4,R=d[i],G=d[i+1],B=d[i+2];
if(R>130&&G<80&&B<80){red.x0=Math.min(red.x0,X);red.x1=Math.max(red.x1,X);red.y0=Math.min(red.y0,y);red.y1=Math.max(red.y1,y);}
if(X>320&&R<110&&G<110&&B<110){dark.x0=Math.min(dark.x0,X);dark.x1=Math.max(dark.x1,X);dark.y0=Math.min(dark.y0,y);dark.y1=Math.max(dark.y1,y);}}
const ri=(1880*W+230)*4;const bgs=[];for(const [X,Y] of [[100,1700],[600,1700],[100,2100],[600,2100],[400,1650]]){const i=(Y*W+X)*4;bgs.push([d[i],d[i+1],d[i+2]])}
return {w:c.width,h:c.height,red,dark,redColor:[d[ri],d[ri+1],d[ri+2]],bgs};},data);
console.log(JSON.stringify(r));}finally{await b.close()}})();

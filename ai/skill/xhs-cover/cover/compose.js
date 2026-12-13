// 首页母版左下角：按参数表 §6/§7 确定性重绘印章与署名
const puppeteer=require('puppeteer-core');const fs=require('fs');const path=require('path');
const D=__dirname, ROOT=path.join(D,'..');
const P={
  seal:{rect:[155,1806,153,163],color:'#A62B1F',text:['一','层'],size:60,gap:22,textColor:'#F4EDDB'},
  sign:{text:'一层檐下',size:53,color:'#29271F',x:350,spacing:3},
  erase:{x:110,y:1770,w:520,h:230,srcY:2040,feather:24},
};
(async()=>{const b=await puppeteer.launch({executablePath:process.env.YOUMIND_CHROME_BIN,headless:true,args:['--no-sandbox','--allow-file-access-from-files']});
try{const p=await b.newPage();
const img='data:image/png;base64,'+fs.readFileSync(path.join(D,'master.png')).toString('base64');
const font='data:font/ttf;base64,'+fs.readFileSync(path.join(ROOT,'fonts/LXGWWenKai-Regular.ttf')).toString('base64');
const out=await p.evaluate(async(img,font,P)=>{
 const f=new FontFace('WK',`url(${font})`);await f.load();document.fonts.add(f);
 const im=new Image();im.src=img;await im.decode();
 const c=document.createElement('canvas');c.width=im.width;c.height=im.height;const x=c.getContext('2d');x.drawImage(im,0,0);
 // 1) 用下方空白宣纸纹理覆盖旧印章与署名（羽化边缘）
 const E=P.erase;const t=document.createElement('canvas');t.width=E.w;t.height=E.h;const tx=t.getContext('2d');
 tx.drawImage(c,E.x,E.srcY,E.w,E.h,0,0,E.w,E.h);
 const m=document.createElement('canvas');m.width=E.w;m.height=E.h;const mx=m.getContext('2d');
 mx.fillStyle='#000';mx.filter=`blur(${E.feather/2}px)`;mx.fillRect(E.feather,E.feather,E.w-2*E.feather,E.h-2*E.feather);
 tx.globalCompositeOperation='destination-in';tx.drawImage(m,0,0);
 x.drawImage(t,E.x,E.y);
 // 测量墨迹包围盒
 const ink=(lines,size,gap,spacing,vertical)=>{const o=document.createElement('canvas');o.width=800;o.height=800;const ox=o.getContext('2d');
  ox.font=`${size}px WK`;ox.fillStyle='#000';ox.textBaseline='alphabetic';ox.letterSpacing=spacing+'px';
  if(vertical){lines.forEach((ch,i)=>ox.fillText(ch,200,300+i*(size+gap)));}else ox.fillText(lines,200,300);
  const d=ox.getImageData(0,0,800,800).data;let x0=1e9,y0=1e9,x1=-1,y1=-1;
  for(let y=0;y<800;y++)for(let X=0;X<800;X++)if(d[(y*800+X)*4+3]>40){x0=Math.min(x0,X);x1=Math.max(x1,X);y0=Math.min(y0,y);y1=Math.max(y1,y);}
  return {cx:(x0+x1)/2-200,cy:(y0+y1)/2-300,w:x1-x0,h:y1-y0,x0:x0-200};};
 // 2) 印章
 const S=P.seal,[sx,sy,sw,sh]=S.rect;x.fillStyle=S.color;x.fillRect(sx,sy,sw,sh);
 const si=ink(S.text,S.size,S.gap,0,true);const ccx=sx+sw/2,ccy=sy+sh/2;
 x.font=`${S.size}px WK`;x.fillStyle=S.textColor;x.textBaseline='alphabetic';
 S.text.forEach((ch,i)=>{const w=x.measureText(ch).width;
   // 每个字水平按自身墨迹居中
   const one=ink([ch],S.size,0,0,true);x.fillText(ch,ccx-one.cx,ccy-si.cy+i*(S.size+S.gap));});
 // 3) 署名：起点 x，墨迹垂直中心与印章中线对齐
 const G=P.sign;const gi=ink(G.text,G.size,0,G.spacing,false);
 x.font=`${G.size}px WK`;x.fillStyle=G.color;x.letterSpacing=G.spacing+'px';x.fillText(G.text,G.x-gi.x0,ccy-gi.cy);x.letterSpacing='0px';
 return {png:c.toDataURL('image/png'),seal:si,sign:gi,center:[ccx,ccy]};},img,font,P);
fs.writeFileSync(path.join(D,'首页母版_单列标题.png'),Buffer.from(out.png.split(',')[1],'base64'));
console.log(JSON.stringify({seal:out.seal,sign:out.sign,center:out.center}));
}finally{await b.close()}})();

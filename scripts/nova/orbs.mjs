// Display each region directly from the supplied four-orb atlas, clipping the adjacent tips.
const cells={
 stats:[208,546,198,195],
 laser:[1179,192,201,194],
 heal:[1211,542,201,192],
 bind:[1164,891,204,195]
};
export function drawOrb(c,img,id,x,y,size){
 const [cx,cy,w,h]=cells[id];
 c.save();c.translate(x,y);c.scale(size/2,size/2);
 const ey=(id==="heal" || id==="bind") ? .863 : .90;
 c.beginPath();c.ellipse(0,0,.916,ey,0,0,2*Math.PI);c.closePath();
 for(const sign of [-1,1]){
  c.moveTo(sign*.09,sign*.84);c.lineTo(sign*.025,sign*.95);c.lineTo(0,sign*1.005);
  c.lineTo(-sign*.025,sign*.95);c.lineTo(-sign*.09,sign*.84);c.closePath();
  c.moveTo(sign*.85,-sign*.13);c.lineTo(sign*1.03,0);c.lineTo(sign*.85,sign*.13);c.closePath();
 }
 c.clip();
 c.imageSmoothingEnabled=true;c.imageSmoothingQuality='high';
 c.drawImage(img,cx-w,cy-h,2*w,2*h,-1,-1,2,2);
 c.restore();
}

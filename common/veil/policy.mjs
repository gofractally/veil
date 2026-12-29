// Policy v1. Two independent positive signals. Thresholds are operational
// choices, not calibrated probabilities of harm. Keep model outputs local.
export const policy=Object.freeze({version:1,nudenet:0.45,marqo:0.80});
const exposed=new Set([2,3,4,6,14]); // buttocks, breast, genitals, anus
export function decide(detections,logits){
  const count=detections.length/22;
  if(!Number.isInteger(count)||count!==2100||logits.length!==2||
    !logits.every(Number.isFinite))throw Error('Unexpected classifier output.');
  // NudeNet returns [1, 4 + 18, 2100]. A pass/fail verdict needs only
  // the strongest relevant class, so duplicate boxes need no suppression.
  let confidence=0;
  for(let i=0;i<count;i++){
    let best=-1,id=-1;
    for(let k=0;k<18;k++){
      const score=detections[(4+k)*count+i];
      if(!Number.isFinite(score)||score<0||score>1)throw Error('Invalid detection score.');
      if(score>best){best=score;id=k;}
    }
    if(exposed.has(id))confidence=Math.max(confidence,best);
  }
  const nsfw=1/(1+Math.exp(logits[1]-logits[0]));
  return confidence<policy.nudenet && nsfw<policy.marqo;
}
export function tensorBytes(rgba,size){
  const plane=size*size,values=new Float32Array(3*plane);
  if(rgba.length!==4*plane)throw Error('Invalid decoded pixels.');
  const detector=size===320;
  // NudeNet 3.4.2 uses OpenCV BGR imdecode and two channel swaps.
  // Marqo's patch transformer expects RGB in [-1,1].
  for(let i=0;i<plane;i++){
    for(let c=0;c<3;c++){
      const v=rgba[4*i+(detector?2-c:c)];
      values[c*plane+i]=detector?v/255:v/127.5-1;
    }
  }
  return values;
}
export function fit(width,height,size){
  const scale=size/Math.max(width,height);
  return size===320?[Math.max(1,Math.round(width*scale)),Math.max(1,Math.round(height*scale))]:[size,size];
}

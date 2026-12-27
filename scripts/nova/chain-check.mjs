// Shared by the check, the GM chat control and the training field.
export const escapeDC=36;
export const skills={athletics:"Athletics",acrobatics:"Acrobatics",unarmed:"Unarmed"};
export const penalties=[0,5,10];
export const grades=["Critical failure","Failure","Success","Critical success"];
export const signed=n=>n>=0?"+"+n:"−"+Math.abs(n);
export function degree(die,total,dc=escapeDC){
 const base=total>=dc+10?3:total>=dc?2:total<=dc-10?0:1;
 return Math.min(3,Math.max(0,base+(die===20?1:die===1?-1:0)));
}
export function threshold(mod){
 // A natural 20 can turn an ordinary failure into a success. It cannot
 // turn a critical failure into a success. A natural 1 also matters.
 for(let die=1;die<=20;die++)if(degree(die,die+mod)>=2)return die;
 return null;
}
export function resultLine(result){
 const {die,total,skill,penalty,grade}=result;
 const mod=total-die+penalty;
 const formula="d20 ("+die+") "+signed(mod)+(penalty?" −"+penalty+" MAP":"");
 return skills[skill]+" · "+formula+" = "+total+" vs DC "+escapeDC+" · "+grades[grade];
}
export function outcome(grade){
 return [
  "Chains hold. No more Escape attempts until the creature’s next turn.",
  "Chains hold.",
  "Chains broken.",
  "Chains broken. The creature may Stride up to 5 ft."
 ][grade];
}

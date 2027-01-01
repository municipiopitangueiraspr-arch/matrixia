// Classification of the existing recorded lot balance, not physical inventory or a disposal decision.
export function lotStockReview(row:{available?:unknown;expired?:unknown;reconciliation_required?:unknown}):"reconciliation"|"expired"|"none"{
 const raw=row.available,quantity=typeof raw==="number"||typeof raw==="string"&&raw.trim()!==""?Number(raw):NaN;
 if(row.reconciliation_required!==false||!Number.isFinite(quantity)||quantity<0)return "reconciliation";
 return row.expired===true&&quantity>0?"expired":"none";
}

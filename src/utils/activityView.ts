type Row = { createdAt?: string; _count?: { exams?: number; submissions?: number } };
export function activityView<T extends Row>(rows: T[], filter: string, order: string) {
  const result = rows.filter(({_count:c}) => {
    switch(filter) {
      case 'created': return (c?.exams ?? 0)>0;
      case 'submitted': return (c?.submissions ?? 0)>0;
      case 'empty': return c?.submissions===0;
      case 'unused': return c?.exams===0 && c.submissions===0;
      default: return true;
    }
  });
  const date=(row:T)=>Date.parse(row.createdAt ?? '') || 0;
  return result.sort((a,b)=>{
    if(order==='oldest') return date(a)-date(b);
    if(order==='exams'||order==='submissions'){
      const delta=(b._count?.[order] ?? -1)-(a._count?.[order] ?? -1);
      if(delta) return delta;
    }
    return date(b)-date(a);
  });
}

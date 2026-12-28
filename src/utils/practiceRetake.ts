// The previous submission only selects an independent browser draft slot.
// It never authorizes an attempt or changes server-side exam policy.
export function practiceSlot(value: string | null | undefined): string | undefined {
  return typeof value === 'string' && /^sub-[a-f0-9]{64}$/.test(value) ? value : undefined;
}

export function practiceRetakeHref(examId:string, previousSubmissionId:string):string {
  const base = '/exam/' + encodeURIComponent(examId);
  const slot = practiceSlot(previousSubmissionId);
  return slot ? base + '?practiceFrom=' + encodeURIComponent(slot) : base;
}

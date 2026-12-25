/** Three-letter names that should not end up on a big screen at an event. */
const BLOCKED = new Set(
  'ASS,FUK,FUC,FUQ,FKU,FCK,SEX,TIT,CUM,FAG,KKK,NIG,NGR,NAZ,SHT,DIK,DIC,COK,COC,KOK,CNT,KUM,PUS,VAG,ANL,HOE,HOR,SLT,WTF,PIS,POO,RAP,SUK,JIZ,XXX,KYS,PEE,BCH,GUK,TRD'.split(','),
);

export function cleanName(name: string): string {
  const letters = name.toUpperCase().replace(/[^A-Z]/g, '').padEnd(3, 'A').slice(0, 3);
  return BLOCKED.has(letters) ? 'YOU' : letters;
}

// What a saved page record says about who may read it. Every page is read-only here.
type AnswerPage={visibility?:string;publicWrite?:boolean};
export type PageAccess='private'|'public-read'|'public-write';
export function pageAccess(page:Pick<AnswerPage,'visibility'|'publicWrite'>):PageAccess{
 return page.visibility==='private'?'private':page.publicWrite?'public-write':'public-read';
}

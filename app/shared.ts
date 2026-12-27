export const plans=[
 {name:'Artist',price:'2.19',share:90,artists:3,labels:0,items:['Up to 3 artists','Releases stay up while subscribed']},
 {name:'Label',price:'3.49',share:95,artists:15,labels:1,items:['15 artists included','Unlimited extra slots at $1 each','Custom label name','Releases stay up after cancellation']},
 {name:'Business',price:'6.99',share:100,artists:Infinity,labels:3,items:['Unlimited artists','3 custom labels','Separate roster for each label','Releases stay up after cancellation']},
 {name:'Max',price:'10.75',share:100,artists:Infinity,labels:Infinity,items:['Everything in Business','Unlimited labels and artists','Pre-save links','Custom contracts']}
]
export const statuses=['In review','Changes requested','Approved','Scheduled','Live','Rejected','Takedown requested','Removed']
export const ticketStates=['Open','In progress','Awaiting reply','Resolved']
export const categories=['Releases','Plans and billing','Artists and labels','Royalties','Other']
export const kinds=['Single','EP','Album']
export type Roster={artist:string,label:string}[]
export function limits(plan:string,extra:number){
 const p=plans.find(x=>x.name===plan)||plans[0]
 return {artists:p.artists+(p.name==='Label'?extra:0),labels:p.labels}
}
export function rosterError(rows:Roster,plan:string,extra:number){
 const cap=limits(plan,extra)
 if(rows.length>cap.artists)return 'This roster exceeds the artist limit. Change your roster or choose another plan.'
 if(cap.labels&&rows.some(r=>!r.label))return 'Add a label name for each artist.'
 if(new Set(rows.map(x=>x.label.toLowerCase()).filter(Boolean)).size>cap.labels)return 'Too many labels for this plan.'
 if(new Set(rows.map(x=>x.artist.toLowerCase()+'|'+x.label.toLowerCase())).size<rows.length)return 'That artist is already on this roster.'
 return ''
}

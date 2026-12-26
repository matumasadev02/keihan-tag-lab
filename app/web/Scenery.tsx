export function TrainMark() {
  return <svg viewBox="0 0 40 40" width="40" height="40" fill="none" aria-hidden="true">
    <rect x="1" y="1" width="38" height="38" rx="12" fill="#105647"/>
    <rect x="10" y="7" width="20" height="21" rx="5" stroke="white" strokeWidth="2"/>
    <path d="M11 19h18M20 8v11M15 28l-4 5m14-5 4 5m-14-2h10" stroke="white" strokeWidth="2"/>
    <path d="M14 23h3m6 0h3" stroke="#ffb952" strokeWidth="2.5"/>
  </svg>;
}

export function Panorama() {
  return <svg aria-hidden="true" className="view" viewBox="0 0 540 410" preserveAspectRatio="xMidYMax slice">
    <defs>
      <linearGradient id="sky" x2="0" y2="1">
        <stop stopColor="#d2ecdf"/><stop offset=".8" stopColor="#fff0c4"/>
      </linearGradient>
      <g id="tower" fill="#588985">
        <path d="M-9 0l7-102h4L9 0m-23-105h28l-6 14H-8zM-7-110H7v5H-7z"/>
        <path stroke="#588985" strokeWidth="3" d="M0-111v-25"/>
      </g>
      <g id="roof"><path d="M-31 0Q-16-2 0-14Q16-2 31 0L13 3v8h-26V3z"/></g>
      <g id="pole" fill="none" stroke="#16483d" strokeWidth="3">
        <path d="M0 0v-129m6 129v-129m-13 7h62m-50 18 27-18m14 0v12"/>
      </g>
      <g id="car">
        <rect width="164" height="63" rx="5" fill="#0c624d"/>
        <path fill="#ffefd0" d="M0 6h164v34H0z"/>
        <path fill="#ee8249" d="M0 39h164v4H0z"/>
        <rect x="26" y="-5" width="95" height="5" rx="2" fill="#486d5a"/>
        {[8,65,122].map(x=><g key={x} transform={'translate('+x+',0)'}>
          <rect y="9" width="23" height="48" rx="1" fill="#15604c"/>
          <path d="M3 12h7v20H3zm10 0h7v20h-7z" fill="#b1d5bd"/>
        </g>)}
        {[35,92].map(x=><g key={x} transform={'translate('+x+',0)'}>
          <rect y="11" width="26" height="22" rx="2" fill="#143b39"/>
          <path d="M2 13h22L2 29" fill="#739e93"/>
        </g>)}
        <path d="M18 63h28v7H18zm100 0h28v7h-28z" fill="#102f30"/>
      </g>
    </defs>
    <path fill="url(#sky)" d="M0 0h540v410H0z"/>
    <circle cx="388" cy="130" r="78" fill="#ffaf50"/>
    <path d="M-10 81h182m-73-12h95m225 30h148M35 120h57" stroke="#fff8dc" strokeWidth="6" strokeLinecap="round"/>
    <path fill="#a2c8af" d="M0 180L95 115l95 53 76-40 74 34 112-41 88 25v106H0z"/>
    <path fill="#7dae9b" d="M0 157l110 40 67-25 85 25 53-16 60-12 112 24 53-29v109H0z"/>
    <use href="#tower" x="167" y="229"/>
    <g fill="#507f72" transform="translate(442 195)">
      <path d="M0 0v-89" stroke="#507f72" strokeWidth="2"/>
      {[0,1,2,3,4].map(i=><use key={i} href="#roof" transform={'translate(0,'+(-i*13)+') scale('+(1-i*.087)+')'}/>)}
    </g>
    <g fill="#5a8d7e">{Array.from({length:27},(_,i)=><rect key={i} x={i*21} y={195-i*7%29} width={17+i%7} height="82"/>)}</g>
    <path fill="#3b776b" d="M0 213l137-5 76 26 131-35 120 18 76-18v104H0z"/>
    <path fill="#a9d9c0" d="M0 277h540v133H0z"/>
    <path fill="#fbe1a1" d="M390 265l-49 83h56l-75 62h134l-79-47h51z"/>
    <path stroke="#eaf0c9" strokeWidth="3" d="M254 392h99m-147-59h74m44 30h154m-95-33h72M50 376h99m22-22h67"/>
    <g transform="translate(-15 242) rotate(-4)">
      <g fill="#194d43">
        <path d="M0 64h600v17H0zm66 10h21v96H66zm186 0h21v104h-21zm183 0h21v111h-21z"/>
        <path stroke="#194d43" strokeWidth="8" fill="none" d="M0 77l75 54 84-54 105 54 90-54 92 54 90-54"/>
      </g>
      <use href="#pole" x="80" y="65"/><use href="#pole" x="516" y="65"/>
      <path d="M0-54q290 25 580 0M0-41h580" fill="none" stroke="#16483d" strokeWidth="2"/>
      <path d="M309 0l-30-22 31-17 27 17-27 22m-13-40h27" stroke="#16483d" strokeWidth="4" fill="none"/>
      <use href="#car" x="-97"/><use href="#car" x="70"/><use href="#car" x="237"/>
      <g transform="translate(397 0)">
        <path d="M0 0h59q12 0 13 15l4 36q0 12-9 12H0z" fill="#07503f"/>
        <path d="M0 6h16v32H0z" fill="#ffefd0"/>
        <path d="M20 7h43l5 29H19z" fill="#123639"/>
        <path d="M24 12h35l-31 19h-4z" fill="#78aea0"/>
        <path d="M44 7v30" stroke="#07503f" strokeWidth="3"/>
        <path d="M0 39h74v4H0z" fill="#f07e40"/>
        <path d="M22 50h10m26 0h10" stroke="#ffdf85" strokeWidth="5"/>
        <path d="M15 61h52v8H15z" fill="#163934"/>
      </g>
      <path stroke="#18392d" strokeWidth="4" d="M0 69h580"/>
    </g>
    <path d="M0 326l33-24 51 53 24-32 60 69 47 18H0zm540-51-23 55-27-8-10 43-70 45h130z" fill="#115445"/>
    <path d="M0 361l40 12 4-22 61 46 43-9 49 22H0zm540 1-45-18 3 32-46 34h88z" fill="#083e35"/>
  </svg>;
}

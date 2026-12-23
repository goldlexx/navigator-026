(function(){
const STOP=new Set('для в на из к под по от с со и у о за'.split(' '));
const norm=s=>String(s??'').normalize('NFKC').toLowerCase().replace(/ё/g,'е').replace(/[^а-яa-z0-9]+/g,' ').trim();
const tokens=s=>norm(s).split(' ').filter(x=>x&&!STOP.has(x));
const normDimToken=t=>t.replace(/^м(\d)/,'m$1').replace(/(\d)х(\d)/g,'$1x$2');
const inflect=s=>s.length>=5?s.replace(/(?:иями|ами|ями|ого|ему|ыми|ими|ая|яя|ое|ее|ые|ие|ов|ев|ам|ям|ах|ях|ом|ем|ой|ей|ы|и|а|я|у|ю|ь)$/,''):s;
const layout=s=>s.replace(/[a-z\[\];',.]/g,c=>('фисвуапршолдьтщзйкыегмцчняхъжэбю'['abcdefghijklmnopqrstuvwxyz[];\',.'.indexOf(c)]||c));
function dist(a,b){let d=Array.from({length:a.length+1},(_,i)=>[i]);for(let j=0;j<=b.length;j++)d[0][j]=j;for(let i=1;i<=a.length;i++)for(let j=1;j<=b.length;j++){d[i][j]=Math.min(d[i-1][j]+1,d[i][j-1]+1,d[i-1][j-1]+(a[i-1]!==b[j-1]));if(i>1&&j>1&&a[i-1]===b[j-2]&&a[i-2]===b[j-1])d[i][j]=Math.min(d[i][j],d[i-2][j-2]+1)}return d[a.length][b.length]}

window.NavigatorSearch={norm,tokens,layout,dist};
})();

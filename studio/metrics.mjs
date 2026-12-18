export const tones={positive:'Olumlu',neutral:'Nötr',negative:'Olumsuz'};
export const label = score=>score>.15?'positive':score<-.15?'negative':'neutral';
export function summarize(names,articles,hours,now){
  const from=now-hours*3600000;
  const groups=Object.fromEntries(Object.keys(names).map(k=>[k,{symbol:k,stories:[],sum:0,positive:0,neutral:0,negative:0}]));
  for(const story of articles){
    if(!Number.isFinite(story.time) || story.time<from || story.time>now) continue;
    for(const [symbol,result] of Object.entries(story.results)){
      const score=result.score;
      if(!Object.hasOwn(groups,symbol) || !Number.isFinite(score) || Math.abs(score)>1)continue;
      const group=groups[symbol],tone=label(score);
      group.stories.push({...story,score,tone,context:result.context});
      group.sum+=score;
      group[tone]++;
    }
  }
  for(const group of Object.values(groups)){
    const count=group.stories.length;
    group.count=count;
    group.avg=count?group.sum/count:null;
    group.tone=count?label(group.avg):'empty';
  }
  return groups;
}

const minute=60000
export function rate(times,now){
  const recent=times.filter(t=>now-t<60*minute)
  if(recent.length>=4)return {estado:'limite',espera:recent[0]+60*minute-now}
  const delay=(recent.at(-1)??-Infinity)+3*minute-now
  if(delay>0)return {estado:'intervalo',espera:delay}
  return {recent}
}

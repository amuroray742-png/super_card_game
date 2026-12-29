/** 《门又开了》审片时间码（秒）。前九镜后，按动作划分片尾的连续段落。 */
export const OPENING_TITLE = '门又开了'
export const PREVIEW_SHOTS = [
  [0, 'convoy'], [4, 'collapse'], [8, 'well'], [10.33, 'canal'], [14, 'gate'],
  [16, 'guard'], [19, 'rift'], [24, 'hospital'], [27, 'answer'], [30, 'rescue'],
  [35, 'hero'], [41, 'charge'],
] as const

export function previewShotAt(time: number) {
  let i = PREVIEW_SHOTS.length - 1
  while (i && time < PREVIEW_SHOTS[i][0]) i--
  return PREVIEW_SHOTS[i][1]
}

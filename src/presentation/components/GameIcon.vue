<script setup lang="ts">
// 24 格单色线描，随容器文字颜色和选中状态变化。
const paths = {
  relics: 'M12 2l7 5v9l-7 6-7-6V7zM5 7l7 4 7-4m-7 4v11M9 5l6 4',
  skillMat: 'M5 21C1 13 9 10 8 4l4 4 3-6c2 5 10 14 2 19M9 21c-2-4 3-6 3-9 2 2 6 6 3 9z',
  relicStone: 'M6 4h12l4 6-10 11L2 10zM2 10h20M6 4l6 17 6-17M9 10l3-6 3 6',
  expBook: 'M6 3h14v18H6a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2zM4 18h16M9 3v15m3-10h5m-5 4h3',
  shards: 'M3 9l8-7-1 11zM4 13l6 4-6 4zM14 3l7 6-8 11 3-10z',
  expedition:
    'M2 2l5 1 12 14-2 2L3 7z M14 19l5-5m-1 4 4 4M13 8l4-5 5-1-1 5-5 5M9 15l-4 4-2-2 4-4m-4 1 7 7m-4-3-4 4',
  camp: 'M2 20h20M4 20l8-14 8 14M8 20l4-7 4 7M2 14l7-8M22 14l-7-8M12 6V2l6 2-6 1',
  temple: 'M9 4h11a1 1 0 0 1 1 1v15a1 1 0 0 1-1 1H9a1 1 0 0 1-1-1V5a1 1 0 0 1 1-1zM8 6L4 7a1 1 0 0 0-1 1l3 12 2-.5M14.5 8.5l1.2 2.6 2.8.3-2.1 1.9.6 2.8-2.5-1.4-2.5 1.4.6-2.8-2.1-1.9 2.8-.3z',
  formation: 'M12 1l5 5-5 5-5-5zM6 8l5 5-5 5-5-5zM18 8l5 5-5 5-5-5zM12 15l4 4-4 4-4-4z',
  forge: 'M8 5V3h8v2M4 10l2-5h12l2 5v10l-8 2-8-2zM4 10l8 2 8-2M9 16h6M12 12v2',
  legacy: 'M12 2l4 6-4 11-4-11z M10 19C4 16 2 11 2 7l5 4m7 8c6-3 8-8 8-12l-5 4M3 19l9 3 9-3',
  back: 'M15 4l-8 8 8 8',
  next: 'M9 4l8 8-8 8',
  settings:
    'M10 2h4l.7 3 2 .9 2.7-1.3 2 3.6-2.1 2.1v3.4l2.1 2.1-2 3.6-2.7-1.3-2 .9-.7 3h-4l-.7-3-2-.9-2.7 1.3-2-3.6 2.1-2.1v-3.4L2.6 8.2l2-3.6 2.7 1.3 2-.9zM15.5 12a3.5 3.5 0 1 1-7 0 3.5 3.5 0 0 1 7 0',
  map: 'M2 5l7-3 6 3 7-3v17l-7 3-6-3-7 3zM9 2v17m6-14v17',
  gift: 'M2 8h20v4H2zM4 12v9h16v-9M12 8v13m0-13C2 8 4 0 8 3q2 1 4 5 2-4 4-5c4-3 6 5-4 5z',
  search: 'M17 10a7 7 0 1 1-14 0 7 7 0 1 1 14 0M15 15l7 7',
  filter: 'M2 6h5m5 0h10M2 17h10m5 0h5M7 4h5v4H7zM12 15h5v4h-5z',
  expand: 'M3 9V3h6m6 0h6v6M3 15v6h6m6 0h6v-6',
  play: 'M6 3l14 9-14 9z',
  close: 'M5 5l14 14M19 5 5 19',
  sound: 'M3 9h4l6-5v16l-6-5H3zM16 9q3 3 0 6M18 5q7 7 0 14',
  mute: 'M3 9h4l6-5v16l-6-5H3zM16 9l6 6M22 9l-6 6',
  star: 'M12 1l3 7 8 .8-6 5.4 1.8 8L12 18l-6.8 4.2L7 14.2 1 8.8 9 8z',
  calendar: 'M3 5h18v16H3zM3 10h18M8 2v5m8-5v5M8 15l3 3 5-5',
  list: 'M4 4h16v5H4zM4 13h16v5H4zM8 6.5h.01M8 15.5h.01',
  more: 'M4 4h6v6H4zM14 4h6v6h-6zM4 14h6v6H4zM14 14h6v6h-6z',
  save: 'M4 3h13l4 4v14H4zM8 3v6h8V3M8 21v-8h9v8',
  order: 'M4 5h9M4 12h13M4 19h17M17 3l3 2-3 2',
  pixel: 'M8 2h8v6H8zM5 10h14v7H5zM8 17v5m8-5v5',
  broom: 'M14 2l-3 9M6 11h11l2 10H4zM9 21l1-5m4 5-1-5',
  lock: 'M5 11h14v10H5zM8 11V7a4 4 0 0 1 8 0v4M12 15v3',
  check: 'M3 3h18v18H3zM7 12l4 4 7-8',
  bond: 'M10 7l3-3a5 5 0 0 1 7 7l-3 3M14 17l-3 3a5 5 0 0 1-7-7l3-3m1 6 8-8',
}
defineProps<{ name: keyof typeof paths; size?: number }>()
</script>
<template>
  <svg
    class="game-icon"
    :width="size ?? 20"
    :height="size ?? 20"
    viewBox="0 0 24 24"
    aria-hidden="true"
    fill="none"
    stroke="currentColor"
    stroke-width="1.55"
    stroke-linecap="round"
    stroke-linejoin="round"
  >
    <path :d="paths[name]" />
  </svg>
</template>

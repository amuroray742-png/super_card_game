<script setup lang="ts">
// 24 格单色线描，随容器文字颜色和选中状态变化。
const paths = {
  expedition:
    'M2 2l5 1 12 14-2 2L3 7z M14 19l5-5m-1 4 4 4M13 8l4-5 5-1-1 5-5 5M9 15l-4 4-2-2 4-4m-4 1 7 7m-4-3-4 4',
  temple: 'M2 20h20M4 20l8-14 8 14M8 20l4-7 4 7M2 14l7-8M22 14l-7-8M12 6V2l6 2-6 1',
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
  star: 'M12 1l3 7 8 .8-6 5.4 1.8 8L12 18l-6.8 4.2L7 14.2 1 8.8 9 8z',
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

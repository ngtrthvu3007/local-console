<script setup lang="ts">
import { useData } from "vitepress";
import { computed, onMounted, ref } from "vue";
import { isLatestOnly, LATEST_BASE } from "./versions";

const { site, page } = useData();
const versions = ref<string[]>([]);
const openVersion = computed(
  () => site.value.base.slice(LATEST_BASE.length, -1) || versions.value[0],
);

onMounted(async () => {
  const response = await fetch(`${LATEST_BASE}versions.json`);
  // Only the published site has the list, not `npm run docs:dev`
  const hasList = response.headers.get("content-type")?.includes("json");
  if (hasList) versions.value = await response.json();
});

async function open(event: Event) {
  const menu = event.target as HTMLSelectElement;
  const version = menu.value;
  // The Back button can show this page again as it was left
  menu.value = openVersion.value;

  const isLatest = version === versions.value[0];
  const base = isLatest ? LATEST_BASE : `${LATEST_BASE}${version}/`;
  const path = page.value.relativePath.replace(/(^|\/)index\.md$|\.md$/, "$1");
  const hasPage =
    (isLatest || !isLatestOnly(path)) && (await fetch(base + path, { method: "HEAD" })).ok;
  location.href = hasPage ? base + path + location.hash : base;
}
</script>

<template>
  <select
    v-if="versions.length"
    class="version-menu"
    aria-label="Docs version"
    :value="openVersion"
    @change="open"
  >
    <option v-for="(version, index) in versions" :key="version" :value="version">
      {{ index === 0 ? `${version} (latest)` : version }}
    </option>
  </select>
</template>

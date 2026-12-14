<script setup lang="ts">
// Overrides @nuxt/content's <pre> to add a copy button.
const props = defineProps<{ code?: string, language?: string, filename?: string, highlights?: number[], meta?: string, class?: string }>()
const copied = ref(false)
async function copy() {
  await navigator.clipboard.writeText(props.code || '')
  copied.value = true
  setTimeout(() => (copied.value = false), 1500)
}
</script>

<template>
  <div class="code">
    <div class="code-head">
      <span>{{ props.filename || props.language }}</span>
      <button type="button" class="copy" :aria-label="copied ? 'Copied' : 'Copy code'" @click="copy">{{ copied ? 'Copied' : 'Copy' }}</button>
    </div>
    <pre :class="props.class"><slot /></pre>
  </div>
</template>

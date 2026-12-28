---
outline: false
---

<script setup>
import { data as releases } from "./changelog.data.ts";
</script>

# What's new

The desktop app updates itself (see [Updating](/start/updating)). The phone app picks up a new version the next time you open it.

<div v-for="r in releases" :key="r.version" class="release">

<h2 :id="'v' + r.version">Local Lib {{ r.version }} <span class="date">· {{ r.date }}</span></h2>

<template v-if="r.features?.length">
<h3>New</h3>
<ul><li v-for="f in r.features" :key="f">{{ f }}</li></ul>
</template>

<template v-if="r.fixes?.length">
<h3>Fixed</h3>
<ul><li v-for="f in r.fixes" :key="f">{{ f }}</li></ul>
</template>

</div>

Downloads for every version are on [GitHub Releases](https://github.com/devvspaces/local-lib-on/releases).

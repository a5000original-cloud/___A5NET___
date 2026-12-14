<template>
  <JoinView v-if="!loggedIn" @joined="loggedIn = true" />
  <FeedView v-else @logout="loggedIn = false" />
</template>

<script setup lang="ts">
import { ref } from 'vue';
import JoinView from './views/JoinView.vue';
import FeedView from './views/FeedView.vue';
import { getToken } from './api';

const loggedIn = ref(!!getToken());
</script>

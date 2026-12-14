<template>
  <JoinView v-if="!loggedIn" @joined="onJoined" />
  <ControlView
    v-else-if="view === 'control' && profile?.role === 'owner'"
    :profile="profile"
    @back="view = 'feed'"
  />
  <ProfileView v-else-if="view === 'profile' && profile" :handle="profile.handle" @back="view = 'feed'" />
  <FeedView
    v-else
    :is-owner="profile?.role === 'owner'"
    @control="view = 'control'"
    @profile="view = 'profile'"
    @logout="logout"
  />
</template>

<script setup lang="ts">
import { onMounted, ref } from 'vue';
import JoinView from './views/JoinView.vue';
import FeedView from './views/FeedView.vue';
import ControlView from './views/ControlView.vue';
import ProfileView from './views/ProfileView.vue';
import { clearToken, getToken, loadMe, type Profile } from './api';

const loggedIn = ref(!!getToken());
const profile = ref<Profile | null>(null);
const view = ref<'feed' | 'control' | 'profile'>('feed');

async function refreshProfile() {
  if (!loggedIn.value) return;
  try {
    profile.value = await loadMe();
  } catch {
    // Токен устарел или недействителен — возвращаем к входу.
    logout();
  }
}

function onJoined() {
  loggedIn.value = true;
  view.value = 'feed';
  refreshProfile();
}

function logout() {
  clearToken();
  profile.value = null;
  loggedIn.value = false;
  view.value = 'feed';
}

onMounted(refreshProfile);
</script>

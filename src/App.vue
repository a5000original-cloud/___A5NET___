<template>
  <JoinView v-if="!loggedIn" @joined="onJoined" />
  <ControlView
    v-else-if="view === 'control' && profile?.role === 'owner'"
    :profile="profile"
    @back="view = 'feed'"
  />
  <ProfileView
    v-else-if="view === 'profile' && profileHandle"
    :handle="profileHandle"
    @back="view = 'feed'"
  />
  <AppsView v-else-if="view === 'apps'" @back="view = 'feed'" @open="openApp" />
  <MiniAppView v-else-if="view === 'app' && appSlug" :slug="appSlug" @back="view = 'apps'" />
  <FeedView
    v-else
    :is-owner="profile?.role === 'owner'"
    @control="view = 'control'"
    @apps="view = 'apps'"
    @profile="profile && openProfile(profile.handle)"
    @open-profile="openProfile"
    @logout="logout"
  />
</template>

<script setup lang="ts">
import { onMounted, ref } from 'vue';
import JoinView from './views/JoinView.vue';
import FeedView from './views/FeedView.vue';
import ControlView from './views/ControlView.vue';
import ProfileView from './views/ProfileView.vue';
import AppsView from './views/AppsView.vue';
import MiniAppView from './views/MiniAppView.vue';
import { clearToken, getToken, loadMe, loadTheme, type Profile, type ThemeInfo } from './api';

const loggedIn = ref(!!getToken());
const profile = ref<Profile | null>(null);
const view = ref<'feed' | 'control' | 'profile' | 'apps' | 'app'>('feed');
// Какой профиль открыт: свой или другого участника по клику в ленте.
const profileHandle = ref<string | null>(null);
// Какое мини-приложение открыто поверх каталога.
const appSlug = ref<string | null>(null);

function openApp(slug: string) {
  appSlug.value = slug;
  view.value = 'app';
}

function openProfile(handle: string) {
  profileHandle.value = handle;
  view.value = 'profile';
}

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

// Тему ставим на корень документа: цвета подхватывают все экраны сразу.
function applyTheme(theme: ThemeInfo) {
  const root = document.documentElement;
  root.dataset.theme = theme.key;
  root.dataset.season = theme.season;
  root.dataset.themeKind = theme.kind;
}

onMounted(() => {
  refreshProfile();
  loadTheme()
    .then(applyTheme)
    .catch(() => {
      // Без темы остаются базовые цвета: экран не ломается.
    });
});
</script>

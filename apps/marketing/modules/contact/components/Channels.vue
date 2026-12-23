<template>
  <!-- Four routes out, no form: this app owns no persistence and no mail transport, so a form
       could only pretend to deliver something. The address is in the text for visitors without
       a mail client. -->
  <ul class="m-0 mt-10 grid list-none gap-4 ps-0 sm:grid-cols-2">
    <li v-for="channel in channels" :key="channel.id" class="card">
      <span
        class="h-9 w-9 grid place-items-center border border-accent/45 bg-accent/8 text-accent"
        aria-hidden="true"
      >
        <Icon class="h-4.5 w-4.5" :name="channel.icon" />
      </span>
      <h2 class="m-0 mt-4 text-base font-700">
        <NuxtLink
          class="focus-ring transition hover:text-accent"
          :to="channel.href"
          external
          :target="channel.href.startsWith('mailto:') ? undefined : '_blank'"
          rel="noreferrer"
        >
          {{ $t(channel.titleKey) }}
        </NuxtLink>
      </h2>
      <p class="m-0 mt-2 text-sm text-muted leading-relaxed">
        {{ $t(channel.bodyKey, { email: site.email }) }}
      </p>
    </li>
  </ul>
</template>

<script setup lang="ts">
const channels = [
  {
    id: 'discussions',
    icon: 'lucide:messages-square',
    href: links.discussions,
    titleKey: 'marketing.pages.contact.discussionsTitle',
    bodyKey: 'marketing.pages.contact.discussionsBody',
  },
  {
    id: 'issues',
    icon: 'lucide:circle-dot',
    href: links.issues,
    titleKey: 'marketing.pages.contact.issuesTitle',
    bodyKey: 'marketing.pages.contact.issuesBody',
  },
  {
    id: 'email',
    icon: 'lucide:mail',
    href: `mailto:${site.email}`,
    titleKey: 'marketing.pages.contact.emailTitle',
    bodyKey: 'marketing.pages.contact.emailBody',
  },
  {
    id: 'security',
    icon: 'lucide:shield-alert',
    href: links.security,
    titleKey: 'marketing.pages.contact.securityTitle',
    bodyKey: 'marketing.pages.contact.securityBody',
  },
] as const;
</script>

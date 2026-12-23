<template>
  <!-- Four routes out, no form: this app owns no persistence and no mail transport, so a form
       could only pretend to deliver something. The address is in the text for visitors without
       a mail client. -->
  <ul class="m-0 min-w-0 list-none border-t border-line ps-0">
    <li v-for="channel in channels" :key="channel.id" class="border-b border-line py-6">
      <h2 class="m-0 text-base font-700">
        <NuxtLink
          class="min-h-11 inline-flex items-center underline underline-offset-4 transition hover:text-link"
          :to="channel.href"
          external
          :target="channel.href.startsWith('mailto:') ? undefined : '_blank'"
          rel="noreferrer"
        >
          {{ $t(channel.titleKey) }}
        </NuxtLink>
      </h2>
      <p class="m-0 max-w-2xl text-muted leading-relaxed">
        {{ $t(channel.bodyKey, { email: site.email }) }}
      </p>
    </li>
  </ul>
</template>

<script setup lang="ts">
const channels = [
  {
    id: 'discussions',
    href: links.discussions,
    titleKey: 'marketing.pages.contact.discussionsTitle',
    bodyKey: 'marketing.pages.contact.discussionsBody',
  },
  {
    id: 'issues',
    href: links.issues,
    titleKey: 'marketing.pages.contact.issuesTitle',
    bodyKey: 'marketing.pages.contact.issuesBody',
  },
  {
    id: 'email',
    href: `mailto:${site.email}`,
    titleKey: 'marketing.pages.contact.emailTitle',
    bodyKey: 'marketing.pages.contact.emailBody',
  },
  {
    id: 'security',
    href: links.security,
    titleKey: 'marketing.pages.contact.securityTitle',
    bodyKey: 'marketing.pages.contact.securityBody',
  },
] as const;
</script>

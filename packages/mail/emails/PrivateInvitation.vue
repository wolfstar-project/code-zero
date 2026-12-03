<script setup>
import ActionButton from './components/ActionButton.vue';
import Base from './layouts/Base.vue';

const { name, inviterName, organizationName, acceptUrl } = useConfig();
</script>

<template>
  <Base preheader="You have been invited to Code Zero.">
    <Text class="m-0 text-[12px] leading-[16px] font-semibold text-[#60636A] dark:text-[#9397A0]">
      Invitation
    </Text>

    <Heading
      level="1"
      class="mt-3 text-[20px] leading-[28px] font-bold tracking-[-0.01em] text-[#16171A] dark:text-[#EDEDEE]"
    >
      You have been invited
    </Heading>

    <!-- The inviter is not always asked for the invitee's name, and an invitation can grant an
         app-wide role rather than a membership, so both halves render away rather than printing an
         empty value. -->
    <Text class="mt-5 text-[15px] leading-[24px] text-[#16171A] dark:text-[#EDEDEE]">
      <template v-if="name">Hello {{ name }},</template>
      <template v-else>Hello,</template>
    </Text>

    <Text class="mt-3 text-[15px] leading-[24px] text-[#16171A] dark:text-[#EDEDEE]">
      <template v-if="organizationName">
        {{ inviterName }} invited you to join <strong>{{ organizationName }}</strong> on Code Zero.
      </template>
      <template v-else> {{ inviterName }} invited you to create an account on Code Zero. </template>
    </Text>

    <div class="pt-7">
      <ActionButton :href="acceptUrl">Accept invitation</ActionButton>
    </div>

    <Text class="mt-7 text-[12px] leading-[20px] text-[#60636A] dark:text-[#9397A0]">
      This link is tied to your email address and can be used once. If you were not expecting it,
      you can ignore this message.
    </Text>

    <Text class="mt-3 text-[12px] leading-[20px] text-[#60636A] dark:text-[#9397A0]">
      If the button does not work, paste this address into your browser:
    </Text>

    <Text
      class="mt-2 font-['JetBrains_Mono',SFMono-Regular,Consolas,'Liberation_Mono',Menlo,monospace] text-[12px] leading-[20px] break-all text-[#60636A] dark:text-[#9397A0]"
    >
      {{ acceptUrl }}
    </Text>
  </Base>
</template>

<script setup>
import ActionButton from './components/ActionButton.vue';
import Base from './layouts/Base.vue';

const { name, resetUrl } = useConfig();
</script>

<template>
  <Base preheader="Choose a new password for your Code Zero account.">
    <Text class="m-0 text-[12px] leading-[16px] font-semibold text-[#60636A] dark:text-[#9397A0]">
      Security
    </Text>

    <Heading
      level="1"
      class="mt-3 text-[20px] leading-[28px] font-bold tracking-[-0.01em] text-[#16171A] dark:text-[#EDEDEE]"
    >
      Reset your password
    </Heading>

    <Text class="mt-5 text-[15px] leading-[24px] text-[#16171A] dark:text-[#EDEDEE]">
      Hello {{ name }},
    </Text>

    <Text class="mt-3 text-[15px] leading-[24px] text-[#16171A] dark:text-[#EDEDEE]">
      Use the link below to choose a new password. If you did not request a reset, your password
      remains unchanged.
    </Text>

    <div class="pt-7">
      <ActionButton :href="resetUrl">Reset password</ActionButton>
    </div>

    <Text class="mt-7 text-[12px] leading-[20px] text-[#60636A] dark:text-[#9397A0]">
      If the button does not work, paste this address into your browser:
    </Text>

    <Text
      class="mt-2 font-['JetBrains_Mono',SFMono-Regular,Consolas,'Liberation_Mono',Menlo,monospace] text-[12px] leading-[20px] break-all text-[#60636A] dark:text-[#9397A0]"
    >
      {{ resetUrl }}
    </Text>
  </Base>
</template>

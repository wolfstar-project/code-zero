import { mountSuspended } from '@nuxt/test-utils/runtime';
import { describe, expect, it } from 'vitest';
import PostCard from '~~/modules/blog/components/PostCard.vue';

const post = {
  path: '/blog/observe-mode-first',
  title: 'Observe mode first, always',
  description: 'Why every run starts read-only.',
  date: '2026-08-06',
  author: 'Code Zero contributors',
  tag: 'safety',
};

describe('BlogPostCard', () => {
  it('renders the post title, excerpt, tag, and author', async () => {
    const wrapper = await mountSuspended(PostCard, { props: { post } });

    expect(wrapper.text()).toContain(post.title);
    expect(wrapper.text()).toContain(post.description);
    expect(wrapper.text()).toContain(post.tag);
    expect(wrapper.text()).toContain(post.author);
  });

  it('shows the byline as text, with no initials', async () => {
    const withInitials = { ...post, authorInitials: 'CZ' };
    const wrapper = await mountSuspended(PostCard, { props: { post: withInitials } });

    expect(wrapper.text()).toContain('Code Zero contributors');
    expect(wrapper.text()).not.toContain('CZ');
  });

  it('links the title and the "read more" affordance to the post path', async () => {
    const wrapper = await mountSuspended(PostCard, { props: { post } });
    const hrefs = wrapper.findAll('a').map((link) => link.attributes('href'));

    expect(hrefs).toContain(post.path);
  });
});

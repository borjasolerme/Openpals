import { BLOG, pageMetadata, POSTS, postPath } from "../../components/site";
import { PostDate } from "../../components/blog/PostDate";

export const metadata = pageMetadata({ title: BLOG.title, description: BLOG.description, path: BLOG.path });

export default function BlogIndex() {
  return (
    <section className="blog">
      <div className="section-head">
        <h1>Blog</h1>
        <p className="two-tone">
          <strong>Guides for running your own AI bots.</strong> On the Claude Code or Codex plan you already have.
        </p>
      </div>
      <ul className="post-list">
        {POSTS.map((post) => (
          <li key={post.slug}>
            <a href={postPath(post)}>
              <h2>{post.heading}</h2>
              <p>{post.description}</p>
              <PostDate value={post.published} />
            </a>
          </li>
        ))}
      </ul>
    </section>
  );
}

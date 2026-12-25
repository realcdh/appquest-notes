// Hardened markdown renderer, taken from the rag-chat template's ChatPage.
import {
  Streamdown,
  defaultRehypePlugins,
  defaultUrlTransform,
  type StreamdownProps,
  type UrlTransform,
} from 'streamdown';

// Markdown can be steered by prompt injection, so only same-origin images and links are kept.
type RehypePluggable = NonNullable<StreamdownProps['rehypePlugins']>[number];
const [harden] = defaultRehypePlugins.harden as Extract<RehypePluggable, unknown[]>;
const rehypePlugins: StreamdownProps['rehypePlugins'] = [
  defaultRehypePlugins.raw,
  defaultRehypePlugins.sanitize,
  [
    harden,
    {
      defaultOrigin: window.location.origin,
      allowedImagePrefixes: [`${window.location.origin}/`],
      allowedLinkPrefixes: [`${window.location.origin}/`],
      allowDataImages: false,
    },
  ],
];

const urlTransform: UrlTransform = (url, key, node) => {
  if (key === 'href' && !/^(https?:|\/|#)/i.test(url)) return null;
  return defaultUrlTransform(url, key, node);
};

export function Markdown({ text }: { text: string }) {
  return (
    <Streamdown animated={false} className="text-sm" rehypePlugins={rehypePlugins} urlTransform={urlTransform}>
      {text}
    </Streamdown>
  );
}

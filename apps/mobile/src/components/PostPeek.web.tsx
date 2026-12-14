import { forwardRef, useImperativeHandle } from "react";

export type PostPeekHandle = {
  play: () => void;
  stop: () => void;
};

type Props = {
  sourceUrl: string | null | undefined;
  visible: boolean;
  style?: unknown;
};

/** The web build has no in-card player; holding the image does nothing extra. */
export const PostPeek = forwardRef<PostPeekHandle, Props>(function PostPeek(_props, ref) {
  useImperativeHandle(ref, () => ({ play: () => {}, stop: () => {} }));
  return null;
});

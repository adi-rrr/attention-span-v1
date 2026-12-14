import { forwardRef, useImperativeHandle, useRef } from "react";
import { StyleSheet, View, type StyleProp, type ViewStyle } from "react-native";
import { WebView } from "react-native-webview";
import { instagramEmbedUrl } from "./PostViewer";

export type PostPeekHandle = {
  /** Show the live post and start its video, if it has one. */
  play: () => void;
  /** Hide it again and pause. */
  stop: () => void;
};

type Props = {
  sourceUrl: string | null | undefined;
  visible: boolean;
  style?: StyleProp<ViewStyle>;
};

// The embed page has the video element once it loads; play it with sound.
const PLAY = `(function(){var v=document.querySelector('video');if(v){v.muted=false;v.play().catch(function(){v.muted=true;v.play();});}})();true;`;
const PAUSE = `(function(){var v=document.querySelector('video');if(v){v.pause();}})();true;`;

/**
 * The live Instagram post, loaded behind the card's image as soon as the card
 * is on screen, so pressing and holding shows it at once. It never takes
 * touches: the card keeps every press and swipe.
 */
export const PostPeek = forwardRef<PostPeekHandle, Props>(function PostPeek(
  { sourceUrl, visible, style },
  ref,
) {
  const web = useRef<WebView>(null);
  const embed = instagramEmbedUrl(sourceUrl);

  useImperativeHandle(ref, () => ({
    play: () => web.current?.injectJavaScript(PLAY),
    stop: () => web.current?.injectJavaScript(PAUSE),
  }));

  if (!embed) return null;
  return (
    <View
      pointerEvents="none"
      style={[StyleSheet.absoluteFill, styles.wrap, style, !visible && styles.hidden]}
    >
      <WebView
        ref={web}
        source={{ uri: embed }}
        // Only the embed itself may load; links inside it go nowhere.
        onShouldStartLoadWithRequest={(req) => req.url.includes("/embed") || req.url.startsWith("about:")}
        setSupportMultipleWindows={false}
        allowsInlineMediaPlayback
        allowsFullscreenVideo={false}
        mediaPlaybackRequiresUserAction={false}
        scrollEnabled={false}
        style={styles.web}
      />
    </View>
  );
});

const styles = StyleSheet.create({
  wrap: { backgroundColor: "#FFFFFF" },
  hidden: { opacity: 0 },
  web: { flex: 1, backgroundColor: "#FFFFFF" },
});

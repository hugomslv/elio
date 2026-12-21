// Hauteur du clavier iOS, avec une animation calée sur celle du clavier.

import { useEffect, useState } from "react";
import { Keyboard, LayoutAnimation, Platform, type KeyboardEvent } from "react-native";

export function useKeyboardHeight(): number {
  const [height, setHeight] = useState(0);

  useEffect(() => {
    // Sur Android, la fenêtre se redimensionne déjà toute seule (adjustResize).
    if (Platform.OS !== "ios") return;
    const animate = (e: KeyboardEvent) =>
      LayoutAnimation.configureNext({
        duration: e.duration || 250,
        update: { type: LayoutAnimation.Types.keyboard },
      });
    const show = Keyboard.addListener("keyboardWillShow", (e) => {
      animate(e);
      setHeight(e.endCoordinates.height);
    });
    const hide = Keyboard.addListener("keyboardWillHide", (e) => {
      animate(e);
      setHeight(0);
    });
    return () => {
      show.remove();
      hide.remove();
    };
  }, []);

  return height;
}

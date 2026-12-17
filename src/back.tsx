import React, {createContext, useContext, useEffect, useRef} from 'react';
import {View} from 'react-native';
import {styles} from './ui';

// What goes back inside each tool, with the innermost screen last.
const steps = new Map<string, (() => void)[]>();
const ToolName = createContext('');

/** The screen of a tool. A hidden one keeps its state. */
export function ToolPage(props: {
  name: string;
  isOpen: boolean;
  children: React.ReactNode;
}): React.JSX.Element {
  return (
    <ToolName.Provider value={props.name}>
      <View style={props.isOpen ? styles.page : styles.hidden}>
        {props.children}
      </View>
    </ToolName.Provider>
  );
}

/**
 * Says how to go back from what the tool shows now, or null on its first screen. If a screen is
 * inside another one, only the outer one should do this for the first screen of the inner one.
 */
export function useBack(step: (() => void) | null) {
  const name = useContext(ToolName);
  const latest = useRef(step);
  latest.current = step;
  const isActive = step !== null;
  useEffect(() => {
    if (!isActive) {
      return;
    }
    const go = () => latest.current?.();
    steps.set(name, [...(steps.get(name) ?? []), go]);
    return () => {
      steps.set(
        name,
        steps.get(name)!.filter(other => other !== go),
      );
    };
  }, [name, isActive]);
}

/** Goes back inside the tool. Returns false if it shows its first screen already. */
export function goBackIn(name: string): boolean {
  const step = steps.get(name)?.slice(-1)[0];
  step?.();
  return step !== undefined;
}

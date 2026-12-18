import type { PluginTheme } from "@getpaseo/plugin";
import { Icon, Modal, ScrollView, SettingsRow } from "@getpaseo/plugin/client/ui";
import { useCallback, useMemo, useRef, useState } from "react";
import {
  Modal as NativeModal,
  Pressable,
  StyleSheet,
  Text,
  View,
  useWindowDimensions,
} from "react-native";
import {
  popoverPlacement,
  type SelectOption,
  type TriggerAnchor,
} from "./model-picker";

export interface ScrollableSelectProps {
  label: string;
  hint?: string;
  error?: string | null;
  value: string;
  options: readonly SelectOption[];
  onValueChange(value: string): void;
  disabled?: boolean;
  theme: PluginTheme;
  compact: boolean;
}

export function ScrollableSelect({
  label,
  hint,
  error,
  value,
  options,
  onValueChange,
  disabled = false,
  theme,
  compact,
}: ScrollableSelectProps) {
  const styles = useMemo(() => createStyles(theme, compact), [theme, compact]);
  const [open, setOpen] = useState(false);
  const [hovered, setHovered] = useState(false);
  const [anchor, setAnchor] = useState<TriggerAnchor | null>(null);
  const [popoverWidth, setPopoverWidth] = useState<number | null>(null);
  const triggerRef = useRef<View>(null);
  const window = useWindowDimensions();

  const selectedLabel = options.find((option) => option.value === value)?.label ?? value;

  const close = useCallback(() => setOpen(false), []);

  const openPicker = useCallback(() => {
    if (disabled) return;
    const trigger = triggerRef.current;
    if (compact || !trigger || typeof trigger.measureInWindow !== "function") {
      setAnchor(null);
      setOpen(true);
      return;
    }
    trigger.measureInWindow((x, y, width, height) => {
      if (width > 0 && height > 0) {
        setAnchor({ x, y, width, height });
      } else {
        setAnchor(null);
      }
      setPopoverWidth(null);
      setOpen(true);
    });
  }, [compact, disabled]);

  const placement = useMemo(
    () => (anchor ? popoverPlacement(anchor, popoverWidth, window.width, window.height) : null),
    [anchor, popoverWidth, window.width, window.height],
  );

  const listMaxHeight = compact || !placement
    ? Math.min(360, Math.max(180, Math.floor(window.height * 0.6)))
    : Math.max(100, placement.maxHeight - 8);

  const list = (
    <ScrollView
      style={{ maxHeight: listMaxHeight }}
      contentContainerStyle={styles.listContent}
      nestedScrollEnabled
      showsVerticalScrollIndicator
    >
      {options.map((option) => (
        <OptionRow
          key={option.value}
          label={option.label}
          checked={option.value === value}
          onPress={() => {
            onValueChange(option.value);
            close();
          }}
          theme={theme}
          styles={styles}
        />
      ))}
    </ScrollView>
  );

  const useSheetModal = compact || !placement;

  return (
    <SettingsRow label={label} hint={hint} error={error}>
      <Pressable
        ref={triggerRef}
        disabled={disabled}
        accessibilityRole="button"
        accessibilityLabel={`${label}: ${selectedLabel}`}
        accessibilityState={{ expanded: open, disabled }}
        onHoverIn={() => setHovered(true)}
        onHoverOut={() => setHovered(false)}
        onPress={openPicker}
        style={({ pressed }) => [
          styles.trigger,
          hovered && !disabled ? styles.triggerHovered : null,
          pressed && !disabled ? styles.triggerPressed : null,
          disabled ? styles.triggerDisabled : null,
        ]}
      >
        <Text style={styles.triggerText} numberOfLines={1}>
          {selectedLabel}
        </Text>
        <Icon name="ChevronDown" size={14} color={theme.colors.foregroundMuted} />
      </Pressable>

      {useSheetModal ? (
        <Modal title={label} open={open} onOpenChange={setOpen}>
          <Modal.Content scrollable={false} contentContainerStyle={styles.modalBody}>
            {list}
          </Modal.Content>
        </Modal>
      ) : (
        <NativeModal transparent visible={open} animationType="none" onRequestClose={close}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={label}
            onPress={close}
            style={styles.backdrop}
          />
          <View
            accessibilityRole="menu"
            onLayout={(event) => setPopoverWidth(event.nativeEvent.layout.width)}
            style={[
              styles.popover,
              {
                left: placement.left,
                ...(placement.top !== undefined ? { top: placement.top } : {}),
                ...(placement.bottom !== undefined ? { bottom: placement.bottom } : {}),
                minWidth: placement.minWidth,
                maxWidth: placement.maxWidth,
                maxHeight: placement.maxHeight,
              },
            ]}
          >
            {list}
          </View>
        </NativeModal>
      )}
    </SettingsRow>
  );
}

function OptionRow({
  label,
  checked,
  onPress,
  theme,
  styles,
}: {
  label: string;
  checked: boolean;
  onPress(): void;
  theme: PluginTheme;
  styles: ReturnType<typeof createStyles>;
}) {
  const [hovered, setHovered] = useState(false);
  return (
    <Pressable
      accessibilityRole="radio"
      accessibilityState={{ checked }}
      accessibilityLabel={label}
      onHoverIn={() => setHovered(true)}
      onHoverOut={() => setHovered(false)}
      onPress={onPress}
      style={({ pressed }) => [
        styles.row,
        checked ? styles.rowSelected : null,
        hovered ? styles.rowHovered : null,
        pressed ? styles.rowPressed : null,
      ]}
    >
      <View style={styles.check}>
        {checked ? <Icon name="Check" size={14} color={theme.colors.foreground} /> : null}
      </View>
      <Text style={[styles.rowLabel, checked ? styles.rowLabelSelected : null]} numberOfLines={1}>
        {label}
      </Text>
    </Pressable>
  );
}

function createStyles(theme: PluginTheme, compact: boolean) {
  return StyleSheet.create({
    trigger: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      gap: 8,
      minHeight: compact ? 38 : 34,
      minWidth: compact ? 140 : 180,
      maxWidth: compact ? 220 : 280,
      paddingVertical: 6,
      paddingHorizontal: 10,
      borderRadius: 8,
      borderWidth: 1,
      borderColor: theme.colors.border,
      backgroundColor: theme.colors.surface0,
    },
    triggerHovered: { backgroundColor: theme.colors.surface1 },
    triggerPressed: { backgroundColor: theme.colors.surface2 },
    triggerDisabled: { opacity: 0.5 },
    triggerText: {
      color: theme.colors.foreground,
      fontSize: 13,
      flexShrink: 1,
    },
    backdrop: { ...StyleSheet.absoluteFillObject },
    popover: {
      position: "absolute",
      overflow: "hidden",
      borderRadius: 10,
      borderWidth: 1,
      borderColor: theme.colors.border,
      backgroundColor: theme.colors.surface1,
      paddingHorizontal: 4,
      paddingVertical: 4,
      shadowColor: "#000",
      shadowOpacity: 0.18,
      shadowRadius: 12,
      shadowOffset: { width: 0, height: 4 },
      elevation: 6,
    },
    modalBody: { paddingHorizontal: 12, paddingVertical: 8, gap: 0 },
    listContent: { paddingVertical: 2 },
    row: {
      flexDirection: "row",
      alignItems: "center",
      gap: 8,
      minHeight: compact ? 42 : 34,
      paddingVertical: 7,
      paddingHorizontal: 8,
      borderRadius: 7,
    },
    rowSelected: { backgroundColor: theme.colors.surface2 },
    rowHovered: { backgroundColor: theme.colors.surface2 },
    rowPressed: { opacity: 0.8 },
    check: { width: 16, alignItems: "center" },
    rowLabel: {
      color: theme.colors.foreground,
      fontSize: 13,
      flexGrow: 1,
      flexShrink: 1,
    },
    rowLabelSelected: { fontWeight: "600" },
  });
}

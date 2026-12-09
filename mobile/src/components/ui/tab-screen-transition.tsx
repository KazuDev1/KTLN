import { StyleSheet, View, ViewProps } from 'react-native';

export function TabScreenTransition({ children, style, ...props }: ViewProps) {
  return (
    <View {...props} style={[styles.container, style]}>
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
});

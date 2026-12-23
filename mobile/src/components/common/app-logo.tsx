import { StyleSheet, View } from 'react-native';
import Svg, { G, Path } from 'react-native-svg';
import { AppText } from '@/components/ui/app-text';
import { useAppTheme } from '@/theme/theme-provider';

// The bird and the lettering share a tight viewBox, without the white canvas
// of the original artwork. Outlines keep the lettering independent of app fonts.
export function AppLogo({
  width = 130,
  variant = 'full',
  tone = 'auto',
}: {
  width?: number;
  variant?: 'full' | 'header';
  tone?: 'auto' | 'light';
}) {
  const { isDark } = useAppTheme();
  const onDark = tone === 'light' || isDark;
  const ink = onDark ? '#F3F7FF' : '#001751';
  const header = variant === 'header';
  return (
    <View accessible accessibilityRole="image" accessibilityLabel={header ? 'PERA' : 'PERA P2P Lending'}
      style={{ width, maxWidth: '100%', aspectRatio: header ? 1210 / 260 : 1320 / 390 }}>
      <Svg width="100%" height="100%" viewBox={header ? '0 0 1210 260' : '106 317 1320 390'}>
        <G transform={header ? 'translate(-72 -213) scale(0.67)' : undefined}>
          <Path fill={onDark ? '#94A8FF' : '#6780FF'} d="M109 634 256 516 425 456 367 551Z" />
          <Path fill={onDark ? '#C9DCFF' : '#031D70'} d="M275 704 424 457 494 419 457 405 499 363Q504 359 512 359H575L531 394 471 532Z" />
          <Path fill={onDark ? '#548BFF' : '#003CF4'} d="M126 320 385 378 494 419 311 476Z" />
        </G>
        <G fill={ink} transform={header ? 'translate(-216 -374)' : undefined}>
          <Path d="M520 599 566 498Q569 493 575 493L699 493Q712 493 718 481L725 462Q730 451 716 451H573L611 411Q613 408 618 408H737Q799 408 776 468L766 493Q745 537 695 537H602L578 599Z" />
          <Path d="M747 599 814 415Q816 409 821 409H1006L967 451H856L845 481H944L905 523H829L818 554H960L922 598Z" />
          <Path d="M954 599 1022 415Q1024 409 1030 409H1160Q1214 409 1199 462L1191 486Q1179 526 1134 536L1169 599H1102L1064 531Q1058 519 1065 506L1069 496Q1071 493 1076 493H1120Q1133 493 1138 481L1145 463Q1150 451 1137 451H1063L1011 599Z" />
          <Path d="M1172 599 1298 415Q1302 409 1309 409H1372L1424 599H1366L1356 568H1271L1303 533H1348L1329 463L1230 599Z" />
          {!header && <G fillRule="evenodd">
            <Path d="M519 687V638H540C566 638 566 672 540 672H530V687ZM530 648V662H539C551 662 551 648 539 648Z" />
            <Path d="M605 649C611 633 643 633 641 654Q641 661 633 668L622 678H642V687H605V679L624 661C639 647 619 642 614 653Z" />
            <Path d="M693 687V638H714C740 638 740 672 714 672H704V687ZM704 648V662H713C725 662 725 648 713 648Z" />
            <Path d="M824 638H835V677H859V687H824ZM907 638H944V648H918V657H941V667H918V678H945V687H907Z" />
            <Path d="M995 687V638H1005L1028 668V638H1039V687H1029L1006 657V687Z" />
            <Path d="M1092 638H1112C1148 638 1148 687 1112 687H1092ZM1103 648V677H1112C1133 677 1133 648 1112 648Z" />
            <Path d="M1191 638H1202V687H1191ZM1256 687V638H1266L1289 668V638H1300V687H1290L1267 657V687Z" />
            <Path d="M1402 644 1395 652C1384 642 1365 647 1365 663Q1366 683 1393 676V669H1380V660H1403V681C1383 696 1353 688 1353 663C1353 638 1382 629 1402 644Z" />
          </G>}
        </G>
      </Svg>
    </View>
  );
}

export function BrandTitle({ title }: { title: string }) {
  const { isDark } = useAppTheme();
  return (
    <View style={styles.column}>
      <AppLogo variant="header" width={114} />
      <AppText
        accessibilityRole="header"
        numberOfLines={1}
        style={[styles.title, { color: isDark ? '#FFFFFF' : '#6B7280' }]}
      >
        {title}
      </AppText>
    </View>
  );
}

const styles = StyleSheet.create({
  column: { alignItems: 'flex-start', flexShrink: 1, minWidth: 0 },
  title: { fontSize: 16, fontWeight: '700', lineHeight: 20, marginTop: 2 },
});

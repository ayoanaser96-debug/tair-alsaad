import { Fragment } from 'react';

import { useTranslation } from 'react-i18next';

import { Tabs } from 'expo-router';

import { DriverTabBar } from '@/components/navigation/DriverTabBar';
import { useDriverForegroundLocationPing } from '@/hooks/useDriverForegroundLocationPing';
import { useActiveShipmentDriver, useDriverMe } from '@/queries/driver';

function DriverLocationLoop() {
  const { data: driver } = useDriverMe(true);
  const { data: active } = useActiveShipmentDriver();
  const status = typeof driver?.status === 'string' ? driver.status : '';
  const can = status === 'active';
  const online = Boolean(driver?.isOnline);
  useDriverForegroundLocationPing(can && online && Boolean(active));
  return null;
}

export default function DriverTabsLayout() {
  const { t } = useTranslation();

  return (
    <Fragment>
      <DriverLocationLoop />
      <Tabs
        tabBar={(props) => <DriverTabBar {...props} />}
        screenOptions={{
          headerShown: false,
        }}
      >
        <Tabs.Screen name="index" options={{ title: t('navigation.requests') }} />
        <Tabs.Screen name="active" options={{ title: t('navigation.active') }} />
        <Tabs.Screen name="earnings" options={{ title: t('navigation.earnings') }} />
        <Tabs.Screen name="profile" options={{ title: t('navigation.profile') }} />
      </Tabs>
    </Fragment>
  );
}

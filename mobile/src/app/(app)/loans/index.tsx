import { Redirect } from 'expo-router';
import React from 'react';

export default function LoansIndexRedirect() {
  return <Redirect href="/(app)/(tabs)/loans" />;
}


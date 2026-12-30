import React from 'react';
import {Link} from 'react-router-dom';

export function Privacy(){
  return <article className="mx-auto max-w-xl space-y-4 p-6 pb-32 text-sm leading-relaxed">
    <h1 className="text-2xl font-bold">NutriScan AI privacy policy</h1>
    <p>Updated 28 December 2026</p>
    <h2 className="font-bold">Camera and food searches</h2>
    <p>NutriScan AI processes camera frames and selected food photos on your device to read labels and barcodes and suggest products. Camera access is optional. You can revoke it through system settings. This version excludes embedded camera images from new scan uploads.</p>
    <p>Online lookups may send barcodes or search terms to Open Food Facts or our web host, Vercel. Loading remote product images also contacts image providers. Those services receive network information such as your IP address. Voice playback uses the selected system speech service, which may process text online.</p>
    <h2 className="font-bold">Accounts and saved records</h2>
    <p>Guest history and preferences stay on this device and can be visible to other guest users. With an account, Google Firebase handles sign-in and stores your user ID, email, profile, dietary and allergy preferences, scan history, favorites and activity counts for synchronization. Feedback includes your message and sender details so administrators can respond. Avoid including private medical information.</p>
    <h2 className="font-bold">Retention and controls</h2>
    <p>Account records are retained until removed. You can delete saved scans or <Link className="underline" to="/delete-account">delete your account and associated records</Link>. Local caches may persist after sign-out. Clear app or site storage on each device to remove cached data, local additions and guest history. This also removes unsynced changes.</p>
    <p>For privacy questions, contact the NutriScan AI team through the feedback form in Settings while signed in.</p>
    <Link className="block underline" to="/settings">Settings</Link>
  </article>
}

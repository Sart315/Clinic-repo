import React from 'react';
import { DoctorHero3D } from '@/src/components/DoctorHero3D';
import { ProblemShowcase } from '@/src/components/ProblemShowcase';
import { PatientReviewsSection } from '@/src/components/PatientReviewsSection';

export default function HomePage() {
  return (
    <div className="w-full bg-[#F8FAFC]">
      {/* 1. Layered 3D Royal Sapphire Cutout Doctor Hero + Floating Cards */}
      <DoctorHero3D />
      {/* 2. Interactive Floating Symptom Toggles + Visual Spotlight Card */}
      <ProblemShowcase showFullDetails={false} />
      {/* 3. Verified Indian Patient Reviews + 4. End of Home Page Clinic Location */}
      <PatientReviewsSection />
    </div>
  );
}

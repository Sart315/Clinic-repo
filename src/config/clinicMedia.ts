import type { StaticImageData } from 'next/image';
import doctorCutoutTransparent from '@/src/assets/images/doctor_cutout_transparent.webp';
import doctorHeroPortrait from '@/src/assets/images/doctor_hero_portrait_1796154055062.jpg';
import symptomFeverCold from '@/src/assets/images/symptom_fever_cold_1796154055729.jpg';
import symptomChildCare from '@/src/assets/images/symptom_child_care_1796154057502.jpg';
import symptomBpDiabetes from '@/src/assets/images/symptom_bp_diabetes_1796154056943.jpg';
import symptomStomachPain from '@/src/assets/images/symptom_stomach_pain_1796154057329.jpg';
import symptomJointGeneral from '@/src/assets/images/symptom_joint_general_1796154059636.jpg';

export type ProblemImageKey = 'fever' | 'child' | 'bp' | 'stomach' | 'joint' | 'general';

export const clinicMedia: {
  doctorCutout: StaticImageData;
  doctorPortrait: StaticImageData;
  problemPhotos: Record<ProblemImageKey, StaticImageData>;
} = {
  doctorCutout: doctorCutoutTransparent,
  doctorPortrait: doctorHeroPortrait,
  problemPhotos: {
    fever: symptomFeverCold,
    child: symptomChildCare,
    bp: symptomBpDiabetes,
    stomach: symptomStomachPain,
    joint: symptomJointGeneral,
    general: doctorHeroPortrait,
  },
};

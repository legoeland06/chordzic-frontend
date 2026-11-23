/**
 * Onglet 🎓 Apprentissage du panneau supérieur (DawView).
 * Extrait le 15/11/2026, sans changement de comportement.
 */
import React from 'react';
import CollapsiblePanel from '../../CollapsiblePanel';
import LearningPanel from '../../LearningPanel';

export interface LearningTabProps {
  setLearningOpen: React.Dispatch<React.SetStateAction<boolean>>;
}

export default function LearningTab({ setLearningOpen }: LearningTabProps) {
  return (
        <div className="p-1"><>
{/* 🎓 Apprentissage — corpus d'exemples → règles affinées (le moteur
            suit le corpus quand le profil est ACTIF). Panneau autonome :
            il interroge directement les routes /corpus, /learn, /rules. */}
        <CollapsiblePanel
          title="🎓 Apprentissage"
          open={true}
          onToggle={() => setLearningOpen(v => !v)}
        >
          <LearningPanel />
        </CollapsiblePanel>
        </></div>
  );
}

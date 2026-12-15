/* Mental Mod - computer-controlled Serious Sam
   Based on Croteam's Serious Engine 1.10 entity code.

This program is free software; you can redistribute it and/or modify
it under the terms of version 2 of the GNU General Public License as published by
the Free Software Foundation


This program is distributed in the hope that it will be useful,
but WITHOUT ANY WARRANTY; without even the implied warranty of
MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE.  See the
GNU General Public License for more details.

You should have received a copy of the GNU General Public License along
with this program; if not, write to the Free Software Foundation, Inc.,
51 Franklin Street, Fifth Floor, Boston, MA 02110-1301 USA. */

950
%{
#include "EntitiesMP/StdH/StdH.h"
#include "ModelsMP/Player/SeriousSam/Player.h"
#include "ModelsMP/Player/SeriousSam/Body.h"
#include "Models/Weapons/DoubleShotgun/DoubleShotgunItem.h"
#include "Models/Weapons/MiniGun/MiniGunItem.h"
#include "Models/Weapons/RocketLauncher/RocketLauncherItem.h"
#include "Models/Weapons/TommyGun/TommyGunItem.h"
#include "Models/Weapons/GrenadeLauncher/GrenadeLauncherItem.h"
#include "Models/Weapons/Laser/LaserItem.h"
#include "EntitiesMP/Bullet.h"
%}

uses "EntitiesMP/EnemyBase";
uses "EntitiesMP/Projectile";

// the weapons Sam can hold
enum MentalSamWeapon {
  0 MSW_NONE           "None",
  1 MSW_SHOTGUN        "Double shotgun",
  2 MSW_MINIGUN        "Minigun",
  3 MSW_ROCKETLAUNCHER "Rocket launcher",
  4 MSW_TOMMYGUN       "Tommygun",
  5 MSW_GRENADELAUNCHER "Grenade launcher",
  6 MSW_LASER          "Laser",
};

%{
// Sam settings, changeable in the console
FLOAT mm_fSamHealth = 300.0f;   // mm_samhealth
FLOAT mm_fSamRegen  = 2.0f;     // mm_samregen  (health per second)
FLOAT mm_fSamDamage = 1.0f;     // mm_samdamage (multiplier for Sam's weapons)
FLOAT mm_fSamAccuracy = 4.0f;   // mm_samaccuracy (aiming error in degrees, bigger = misses more)
FLOAT mm_fSamTurnSpeed = 300.0f; // mm_samturn (how fast Sam can turn, degrees per second)

// how Sam likes each weapon: usable distance and how much he likes it
// (weapon table idea from Dreamy Cecil's bot mod)
struct SamWeaponInfo {
  FLOAT swi_fMinDist;
  FLOAT swi_fMaxDist;
  FLOAT swi_fLike;
};
static const SamWeaponInfo _aswiSamWeapons[7] = {
  {  0.0f,   0.0f, 0.0f },   // none
  {  0.0f,  10.0f, 4.0f },   // double shotgun
  {  6.0f,  60.0f, 3.0f },   // minigun
  { 15.0f, 100.0f, 2.0f },   // rocket launcher
  {  4.0f,  50.0f, 1.5f },   // tommygun
  { 10.0f,  35.0f, 1.0f },   // grenade launcher (only against walking enemies)
  {  8.0f,  80.0f, 2.0f },   // laser
};

// info structure
static EntityInfo eiMentalSam = {
  EIBT_FLESH, 100.0f,
  0.0f, 1.7f, 0.0f,     // source (eyes)
  0.0f, 1.0f, 0.0f,     // target (body)
};

// movement flags (same values as in EnemyBase)
#ifndef MF_MOVEZ
#define MF_MOVEZ    (1L<<0)
#define MF_ROTATEH  (1L<<1)
#endif

// where the weapon fires from, relative to Sam
#define SAM_FIREPOS FLOAT3D(0.25f, 1.35f, -0.6f)

void CMentalSam_OnInitClass(void)
{
  _pShell->DeclareSymbol("persistent user FLOAT mm_samhealth;", (void *) &mm_fSamHealth);
  _pShell->DeclareSymbol("persistent user FLOAT mm_samregen;",  (void *) &mm_fSamRegen);
  _pShell->DeclareSymbol("persistent user FLOAT mm_samdamage;", (void *) &mm_fSamDamage);
  _pShell->DeclareSymbol("persistent user FLOAT mm_samaccuracy;", (void *) &mm_fSamAccuracy);
  _pShell->DeclareSymbol("persistent user FLOAT mm_samturn;", (void *) &mm_fSamTurnSpeed);
}
%}


class CMentalSam : CEnemyBase {
name      "MentalSam";
thumbnail "";
features  "ImplementsOnInitClass";

properties:
  1 enum MentalSamWeapon m_iSamWeapon = MSW_NONE,
  2 FLOAT m_fStrafe = 1.0f,       // which side to strafe to next
  3 INDEX m_iShot = 0,            // shot counter inside an attack
  4 FLOAT m_fSamDist = 0.0f,      // distance to the target when the attack started
  5 FLOAT m_fSideDir = 1.0f,      // strafing direction (-1 left, +1 right)
  6 FLOAT m_tmChangeSide = 0.0f,  // when to pick a new strafing direction
  7 FLOAT3D m_vLastPos = FLOAT3D(0,0,0), // for noticing that Sam is stuck
  8 FLOAT m_tmLastPosCheck = 0.0f,
  9 FLOAT m_tmWeaponSince = 0.0f,    // when Sam took out the current weapon
 11 FLOAT m_tmWeaponKeep = 5.0f,     // how long he wants to keep using it
 12 ANGLE3D m_aAimError = ANGLE3D(0,0,0), // how far off his aim currently is
 13 FLOAT m_tmAimError = 0.0f,       // when to pick a new aiming error
 14 INDEX m_ctBursts = 0,            // bursts fired since the last short pause
 10 CSoundObject m_soWeapon,

components:
  1 class   CLASS_BASE            "Classes\\EnemyBase.ecl",
  2 class   CLASS_PROJECTILE      "Classes\\Projectile.ecl",
  3 class   CLASS_BULLET          "Classes\\Bullet.ecl",

// weapons in Sam's hands
 10 model   MODEL_DOUBLESHOTGUN   "Models\\Weapons\\DoubleShotgun\\DoubleShotgunItem.mdl",
 11 model   MODEL_DS_HANDLE       "Models\\Weapons\\DoubleShotgun\\Dshotgunhandle.mdl",
 12 model   MODEL_DS_BARRELS      "Models\\Weapons\\DoubleShotgun\\Dshotgunbarrels.mdl",
 13 model   MODEL_DS_SWITCH       "Models\\Weapons\\DoubleShotgun\\Switch.mdl",
 14 texture TEXTURE_DS_HANDLE     "Models\\Weapons\\DoubleShotgun\\Handle.tex",
 15 texture TEXTURE_DS_BARRELS    "Models\\Weapons\\DoubleShotgun\\Barrels.tex",
 16 texture TEXTURE_DS_SWITCH     "Models\\Weapons\\DoubleShotgun\\Switch.tex",

 20 model   MODEL_MINIGUN         "Models\\Weapons\\MiniGun\\MiniGunItem.mdl",
 21 model   MODEL_MG_BARRELS      "Models\\Weapons\\MiniGun\\Barrels.mdl",
 22 model   MODEL_MG_BODY         "Models\\Weapons\\MiniGun\\Body.mdl",
 23 model   MODEL_MG_ENGINE       "Models\\Weapons\\MiniGun\\Engine.mdl",
 24 texture TEXTURE_MG_BODY       "Models\\Weapons\\MiniGun\\Body.tex",
 25 texture TEXTURE_MG_BARRELS    "Models\\Weapons\\MiniGun\\Barrels.tex",

 30 model   MODEL_ROCKETLAUNCHER  "Models\\Weapons\\RocketLauncher\\RocketLauncherItem.mdl",
 31 model   MODEL_RL_BODY         "Models\\Weapons\\RocketLauncher\\Body.mdl",
 32 texture TEXTURE_RL_BODY       "Models\\Weapons\\RocketLauncher\\Body.tex",
 33 model   MODEL_RL_ROTATINGPART "Models\\Weapons\\RocketLauncher\\RotatingPart.mdl",
 34 texture TEXTURE_RL_ROTATINGPART "Models\\Weapons\\RocketLauncher\\RotatingPart.tex",
 35 model   MODEL_RL_ROCKET       "Models\\Weapons\\RocketLauncher\\Projectile\\Rocket.mdl",
 36 texture TEXTURE_RL_ROCKET     "Models\\Weapons\\RocketLauncher\\Projectile\\Rocket.tex",

 40 model   MODEL_TOMMYGUN        "Models\\Weapons\\TommyGun\\TommyGunItem.mdl",
 41 model   MODEL_TG_BODY         "Models\\Weapons\\TommyGun\\Body.mdl",
 42 model   MODEL_TG_SLIDER       "Models\\Weapons\\TommyGun\\Slider.mdl",
 43 texture TEXTURE_TG_BODY       "Models\\Weapons\\TommyGun\\Body.tex",

 60 model   MODEL_GRENADELAUNCHER "Models\\Weapons\\GrenadeLauncher\\GrenadeLauncherItem.mdl",
 61 model   MODEL_GL_BODY         "Models\\Weapons\\GrenadeLauncher\\Body.mdl",
 62 model   MODEL_GL_MOVINGPART   "Models\\Weapons\\GrenadeLauncher\\MovingPipe.mdl",
 63 texture TEXTURE_GL_BODY       "Models\\Weapons\\GrenadeLauncher\\Body.tex",
 64 texture TEXTURE_GL_MOVINGPART "Models\\Weapons\\GrenadeLauncher\\MovingPipe.tex",

 70 model   MODEL_LASER           "Models\\Weapons\\Laser\\LaserItem.mdl",
 71 model   MODEL_LS_BODY         "Models\\Weapons\\Laser\\Body.mdl",
 72 model   MODEL_LS_BARREL       "Models\\Weapons\\Laser\\Barrel.mdl",
 73 texture TEXTURE_LS_BODY       "Models\\Weapons\\Laser\\Body.tex",
 74 texture TEXTURE_LS_BARREL     "Models\\Weapons\\Laser\\Barrel.tex",

// sounds
 50 sound   SOUND_DS_FIRE         "Models\\Weapons\\DoubleShotgun\\Sounds\\Fire.wav",
 51 sound   SOUND_MG_FIRE         "Models\\Weapons\\MiniGun\\Sounds\\Fire.wav",
 52 sound   SOUND_RL_FIRE         "Models\\Weapons\\RocketLauncher\\Sounds\\_Fire.wav",
 53 sound   SOUND_WOUND           "Sounds\\Player\\WoundStrong.wav",
 54 sound   SOUND_DEATH           "Sounds\\Player\\Death.wav",
 55 sound   SOUND_TG_FIRE         "Models\\Weapons\\TommyGun\\Sounds\\_Fire.wav",
 56 sound   SOUND_GL_FIRE         "Models\\Weapons\\GrenadeLauncher\\Sounds\\_Fire.wav",
 57 sound   SOUND_LS_FIRE         "Models\\Weapons\\Laser\\Sounds\\_Fire.wav",

functions:

  // describe how this enemy killed player
  virtual CTString GetPlayerKillDescription(const CTString &strPlayerName, const EDeath &eDeath)
  {
    CTString str;
    str.PrintF(TRANSV("Sam shot %s"), (const char *) strPlayerName);
    return str;
  }

  /* Entity info */
  void *GetEntityInfo(void) {
    return &eiMentalSam;
  };

  void Precache(void) {
    CEnemyBase::Precache();
    PrecacheClass(CLASS_PROJECTILE, PRT_ROCKET);
    PrecacheClass(CLASS_PROJECTILE, PRT_GRENADE);
    PrecacheClass(CLASS_PROJECTILE, PRT_LASER_RAY);
    PrecacheModel(MODEL_TOMMYGUN);
    PrecacheModel(MODEL_TG_BODY);
    PrecacheModel(MODEL_TG_SLIDER);
    PrecacheModel(MODEL_GRENADELAUNCHER);
    PrecacheModel(MODEL_GL_BODY);
    PrecacheModel(MODEL_GL_MOVINGPART);
    PrecacheModel(MODEL_LASER);
    PrecacheModel(MODEL_LS_BODY);
    PrecacheModel(MODEL_LS_BARREL);
    PrecacheSound(SOUND_TG_FIRE);
    PrecacheSound(SOUND_GL_FIRE);
    PrecacheSound(SOUND_LS_FIRE);
    PrecacheClass(CLASS_BULLET);
    PrecacheModel(MODEL_DOUBLESHOTGUN);
    PrecacheModel(MODEL_DS_HANDLE);
    PrecacheModel(MODEL_DS_BARRELS);
    PrecacheModel(MODEL_DS_SWITCH);
    PrecacheModel(MODEL_MINIGUN);
    PrecacheModel(MODEL_MG_BARRELS);
    PrecacheModel(MODEL_MG_BODY);
    PrecacheModel(MODEL_MG_ENGINE);
    PrecacheModel(MODEL_ROCKETLAUNCHER);
    PrecacheModel(MODEL_RL_BODY);
    PrecacheModel(MODEL_RL_ROTATINGPART);
    PrecacheModel(MODEL_RL_ROCKET);
    PrecacheSound(SOUND_DS_FIRE);
    PrecacheSound(SOUND_MG_FIRE);
    PrecacheSound(SOUND_RL_FIRE);
    PrecacheSound(SOUND_WOUND);
    PrecacheSound(SOUND_DEATH);
  };

  // Sam's targets are the enemies, not the players
  BOOL IsValidForEnemy(CEntity *pen)
  {
    if (pen==NULL || pen==this) {
      return FALSE;
    }
    if (!IsDerivedFromClass(pen, "Enemy Base") || IsOfClass(pen, "MentalSam")) {
      return FALSE;
    }
    if (!(pen->GetFlags()&ENF_ALIVE) || (pen->GetFlags()&ENF_DELETED)) {
      return FALSE;
    }
    if (((CEnemyBase*)pen)->m_bTemplate) {
      return FALSE;
    }
    return TRUE;
  }

  // the upper body (where the weapons are attached)
  CModelObject *SamBody(void)
  {
    CAttachmentModelObject *pamo = GetModelObject()->GetAttachmentModel(PLAYER_ATTACHMENT_TORSO);
    if (pamo==NULL) {
      return NULL;
    }
    return &pamo->amo_moModelObject;
  }

  void SamBodyAnim(INDEX iAnim, ULONG ulFlags)
  {
    CModelObject *pmoBody = SamBody();
    if (pmoBody!=NULL) {
      pmoBody->PlayAnim(iAnim, ulFlags);
    }
  }

  // add one model attachment
  CModelObject *SamAttach(CModelObject *pmo, INDEX iAttachment, ULONG ulModel, ULONG ulTexture)
  {
    if (pmo==NULL) {
      return NULL;
    }
    CAttachmentModelObject *pamo = pmo->AddAttachmentModel(iAttachment);
    if (pamo==NULL) {
      return NULL;
    }
    pamo->amo_moModelObject.SetData(GetModelDataForComponent(ulModel));
    pamo->amo_moModelObject.mo_toTexture.SetData(GetTextureDataForComponent(ulTexture));
    return &pamo->amo_moModelObject;
  }

  // put a weapon in Sam's hands
  void SamSetWeapon(INDEX iWeapon)
  {
    CModelObject *pmoBody = SamBody();
    if (pmoBody==NULL) {
      return;
    }
    pmoBody->RemoveAttachmentModel(BODY_ATTACHMENT_DOUBLE_SHOTGUN);
    pmoBody->RemoveAttachmentModel(BODY_ATTACHMENT_MINIGUN);
    pmoBody->RemoveAttachmentModel(BODY_ATTACHMENT_ROCKET_LAUNCHER);
    pmoBody->RemoveAttachmentModel(BODY_ATTACHMENT_TOMMYGUN);
    pmoBody->RemoveAttachmentModel(BODY_ATTACHMENT_GRENADE_LAUNCHER);
    pmoBody->RemoveAttachmentModel(BODY_ATTACHMENT_LASER);

    CModelObject *pmo = NULL;
    if (iWeapon==MSW_SHOTGUN) {
      pmo = SamAttach(pmoBody, BODY_ATTACHMENT_DOUBLE_SHOTGUN, MODEL_DOUBLESHOTGUN, TEXTURE_DS_HANDLE);
      SamAttach(pmo, DOUBLESHOTGUNITEM_ATTACHMENT_BARRELS, MODEL_DS_BARRELS, TEXTURE_DS_BARRELS);
      SamAttach(pmo, DOUBLESHOTGUNITEM_ATTACHMENT_HANDLE,  MODEL_DS_HANDLE,  TEXTURE_DS_HANDLE);
      SamAttach(pmo, DOUBLESHOTGUNITEM_ATTACHMENT_SWITCH,  MODEL_DS_SWITCH,  TEXTURE_DS_SWITCH);
      SamBodyAnim(BODY_ANIM_SHOTGUN_STAND, AOF_LOOPING);
    } else if (iWeapon==MSW_MINIGUN) {
      pmo = SamAttach(pmoBody, BODY_ATTACHMENT_MINIGUN, MODEL_MINIGUN, TEXTURE_MG_BODY);
      SamAttach(pmo, MINIGUNITEM_ATTACHMENT_BARRELS, MODEL_MG_BARRELS, TEXTURE_MG_BARRELS);
      SamAttach(pmo, MINIGUNITEM_ATTACHMENT_BODY,    MODEL_MG_BODY,    TEXTURE_MG_BODY);
      SamAttach(pmo, MINIGUNITEM_ATTACHMENT_ENGINE,  MODEL_MG_ENGINE,  TEXTURE_MG_BARRELS);
      SamBodyAnim(BODY_ANIM_MINIGUN_STAND, AOF_LOOPING);
    } else if (iWeapon==MSW_ROCKETLAUNCHER) {
      pmo = SamAttach(pmoBody, BODY_ATTACHMENT_ROCKET_LAUNCHER, MODEL_ROCKETLAUNCHER, TEXTURE_RL_BODY);
      SamAttach(pmo, ROCKETLAUNCHERITEM_ATTACHMENT_BODY,         MODEL_RL_BODY,         TEXTURE_RL_BODY);
      SamAttach(pmo, ROCKETLAUNCHERITEM_ATTACHMENT_ROTATINGPART, MODEL_RL_ROTATINGPART, TEXTURE_RL_ROTATINGPART);
      SamAttach(pmo, ROCKETLAUNCHERITEM_ATTACHMENT_ROCKET1,      MODEL_RL_ROCKET,       TEXTURE_RL_ROCKET);
      SamAttach(pmo, ROCKETLAUNCHERITEM_ATTACHMENT_ROCKET2,      MODEL_RL_ROCKET,       TEXTURE_RL_ROCKET);
      SamAttach(pmo, ROCKETLAUNCHERITEM_ATTACHMENT_ROCKET3,      MODEL_RL_ROCKET,       TEXTURE_RL_ROCKET);
      SamAttach(pmo, ROCKETLAUNCHERITEM_ATTACHMENT_ROCKET4,      MODEL_RL_ROCKET,       TEXTURE_RL_ROCKET);
      SamBodyAnim(BODY_ANIM_MINIGUN_STAND, AOF_LOOPING);
    } else if (iWeapon==MSW_TOMMYGUN) {
      pmo = SamAttach(pmoBody, BODY_ATTACHMENT_TOMMYGUN, MODEL_TOMMYGUN, TEXTURE_TG_BODY);
      SamAttach(pmo, TOMMYGUNITEM_ATTACHMENT_BODY,   MODEL_TG_BODY,   TEXTURE_TG_BODY);
      SamAttach(pmo, TOMMYGUNITEM_ATTACHMENT_SLIDER, MODEL_TG_SLIDER, TEXTURE_TG_BODY);
      SamBodyAnim(BODY_ANIM_SHOTGUN_STAND, AOF_LOOPING);
    } else if (iWeapon==MSW_GRENADELAUNCHER) {
      pmo = SamAttach(pmoBody, BODY_ATTACHMENT_GRENADE_LAUNCHER, MODEL_GRENADELAUNCHER, TEXTURE_GL_BODY);
      SamAttach(pmo, GRENADELAUNCHERITEM_ATTACHMENT_BODY,        MODEL_GL_BODY,       TEXTURE_GL_BODY);
      SamAttach(pmo, GRENADELAUNCHERITEM_ATTACHMENT_MOVING_PART, MODEL_GL_MOVINGPART, TEXTURE_GL_MOVINGPART);
      SamBodyAnim(BODY_ANIM_MINIGUN_STAND, AOF_LOOPING);
    } else if (iWeapon==MSW_LASER) {
      pmo = SamAttach(pmoBody, BODY_ATTACHMENT_LASER, MODEL_LASER, TEXTURE_LS_BODY);
      SamAttach(pmo, LASERITEM_ATTACHMENT_BODY,      MODEL_LS_BODY,   TEXTURE_LS_BODY);
      SamAttach(pmo, LASERITEM_ATTACHMENT_LEFTUP,    MODEL_LS_BARREL, TEXTURE_LS_BARREL);
      SamAttach(pmo, LASERITEM_ATTACHMENT_LEFTDOWN,  MODEL_LS_BARREL, TEXTURE_LS_BARREL);
      SamAttach(pmo, LASERITEM_ATTACHMENT_RIGHTUP,   MODEL_LS_BARREL, TEXTURE_LS_BARREL);
      SamAttach(pmo, LASERITEM_ATTACHMENT_RIGHTDOWN, MODEL_LS_BARREL, TEXTURE_LS_BARREL);
      SamBodyAnim(BODY_ANIM_SHOTGUN_STAND, AOF_LOOPING);
    }
    m_iSamWeapon = (MentalSamWeapon) iWeapon;
  }

  // would Sam fall down a pit moving this way? (checks 3 meters ahead)
  // (idea from Dreamy Cecil's bot mod)
  BOOL SamWouldFall(const FLOAT3D &vMoveRelative)
  {
    FLOAT fLen = vMoveRelative.Length();
    if (fLen<0.1f) {
      return FALSE;
    }
    FLOAT3D vCheck = vMoveRelative/fLen*3.0f + FLOAT3D(0.0f, 2.0f, 0.0f);
    const FLOAT3D vNextOld = en_vNextPosition;
    const FLOAT fStepOld = en_fStepDnHeight;
    en_vNextPosition = GetPlacement().pl_PositionVector + vCheck*GetRotationMatrix();
    en_fStepDnHeight = 16.0f;
    BOOL bFall = WouldFallInNextPosition();
    en_vNextPosition = vNextOld;
    en_fStepDnHeight = fStepOld;
    return bFall;
  }

  // fight like a player: always face the target, keep strafing around it,
  // back off when it's too close and close in when it's too far
  // (strafing behaviour inspired by Dreamy Cecil's bot mod)
  ULONG SamCombatMovement(FLOAT tmUpdate)
  {
    ULONG ulFlags = 0;
    if (!IsValidForEnemy(m_penEnemy)) {
      StopMoving();
      return 0;
    }
    const FLOAT tmNow = _pTimer->CurrentTick();

    // pick a random strafing side every 2-4 seconds
    if (tmNow>=m_tmChangeSide) {
      m_fSideDir = (IRnd()%2==0) ? -1.0f : 1.0f;
      m_tmChangeSide = tmNow + 2.0f + FRnd()*2.0f;
    }
    // if Sam barely moved in the last second, he's stuck: go the other way
    if (tmNow>=m_tmLastPosCheck+1.0f) {
      FLOAT fMoved = (GetPlacement().pl_PositionVector-m_vLastPos).Length();
      if (fMoved<1.0f) {
        m_fSideDir = -m_fSideDir;
        m_tmChangeSide = tmNow + 2.0f;
      }
      m_vLastPos = GetPlacement().pl_PositionVector;
      m_tmLastPosCheck = tmNow;
    }

    // face the target
    FLOAT3D vToEnemy = m_penEnemy->GetPlacement().pl_PositionVector-GetPlacement().pl_PositionVector;
    FLOAT fDist = vToEnemy.Length();
    FLOAT3D vDir = vToEnemy;
    vDir.SafeNormalize();
    ANGLE aHeading = NormalizeAngle(GetRelativeHeading(vDir));
    tmUpdate = ClampDn(tmUpdate, _pTimer->TickQuantum);
    const FLOAT fTurn = ClampDn(mm_fSamTurnSpeed, 30.0f);
    SetDesiredRotation(ANGLE3D(Clamp(aHeading/tmUpdate, -fTurn, fTurn), 0, 0));
    if (Abs(aHeading)>1.0f) {
      ulFlags |= MF_ROTATEH;
    }

    // strafe sideways all the time, harder when hurt
    FLOAT fHurt = 1.0f-Clamp(GetHealth()/ClampDn(m_fMaxHealth, 1.0f), 0.0f, 1.0f);
    FLOAT3D vMove(m_fSideDir*(5.0f+4.0f*fHurt), 0.0f, 0.0f);
    // back off when too close, close in when too far (+z is backwards)
    if (fDist<8.0f) {
      vMove(3) = 7.0f;
    } else if (fDist>50.0f) {
      vMove(3) = -7.0f;
    }
    // don't run into a pit
    if (SamWouldFall(vMove)) {
      m_fSideDir = -m_fSideDir;
      vMove(1) = -vMove(1);
      if (SamWouldFall(vMove)) {
        vMove = FLOAT3D(0.0f, 0.0f, 0.0f);
      }
    }
    SetDesiredTranslation(vMove);
    if (vMove.Length()>0.1f) {
      ulFlags |= MF_MOVEZ;
    }

    // legs
    if (vMove(3)>1.0f) {
      StartModelAnim(PLAYER_ANIM_BACKPEDALRUN, AOF_LOOPING|AOF_NORESTART);
    } else if (vMove.Length()>0.1f) {
      RunningAnim();
    } else {
      StandingAnim();
    }
    return ulFlags;
  }

  // in a fight, Sam moves his own way instead of walking straight at the enemy like a monster
  ULONG SetDesiredMovement(void)
  {
    if (m_dtDestination==DT_PLAYERCURRENT && IsValidForEnemy(m_penEnemy)) {
      return SamCombatMovement(m_fMoveFrequency);
    }
    return CEnemyBase::SetDesiredMovement();
  }
  void MovementAnimation(ULONG ulFlags)
  {
    // in a fight the legs animation is already set by SamCombatMovement()
    if (m_dtDestination==DT_PLAYERCURRENT && IsValidForEnemy(m_penEnemy)) {
      return;
    }
    CEnemyBase::MovementAnimation(ulFlags);
  }
  // check more often than monsters do, so Sam reacts quickly
  FLOAT GetAttackMoveFrequency(FLOAT fEnemyDistance)
  {
    return 0.1f;
  }

  // ---------- aiming like a person, not an aimbot ----------

  // which way is the target, relative to where Sam is facing (degrees, 0 = straight ahead)
  ANGLE SamAngleToEnemy(void)
  {
    if (m_penEnemy==NULL) {
      return 180.0f;
    }
    FLOAT3D vDir = m_penEnemy->GetPlacement().pl_PositionVector-GetPlacement().pl_PositionVector;
    vDir.SafeNormalize();
    return NormalizeAngle(GetRelativeHeading(vDir));
  }

  // is Sam facing the target well enough to shoot?
  BOOL SamCanShoot(void)
  {
    return IsValidForEnemy(m_penEnemy) && Abs(SamAngleToEnemy())<25.0f;
  }

  // the point Sam is trying to hit
  FLOAT3D SamTargetPoint(void)
  {
    FLOAT3D vTarget;
    EntityInfo *pei = (EntityInfo*) (m_penEnemy->GetEntityInfo());
    if (pei!=NULL) {
      GetEntityInfoPosition(m_penEnemy, pei->vTargetCenter, vTarget);
    } else {
      vTarget = m_penEnemy->GetPlacement().pl_PositionVector;
    }
    return vTarget;
  }

  // the direction Sam's gun points to: where his body faces (he may still be turning),
  // tilted up/down towards the target, plus a small human aiming error
  ANGLE3D SamAimAngles(const FLOAT3D &vGun, const FLOAT3D &vTarget)
  {
    const FLOAT tmNow = _pTimer->CurrentTick();
    // pick a new aiming error now and then; moving targets are harder to hit
    if (tmNow>=m_tmAimError) {
      FLOAT fError = ClampDn(mm_fSamAccuracy, 0.0f);
      if (m_penEnemy!=NULL && (m_penEnemy->GetPhysicsFlags()&EPF_MOVABLE)) {
        FLOAT fSpeed = ((CMovableEntity&)*m_penEnemy).en_vCurrentTranslationAbsolute.Length();
        fError *= 1.0f + fSpeed/10.0f;
      }
      m_aAimError = ANGLE3D((FRnd()-0.5f)*2.0f*fError, (FRnd()-0.5f)*2.0f*fError, 0.0f);
      m_tmAimError = tmNow + 0.3f + FRnd()*0.4f;
    }
    ANGLE3D aToTarget;
    DirectionVectorToAngles((vTarget-vGun).SafeNormalize(), aToTarget);
    return ANGLE3D(GetPlacement().pl_OrientationAngle(1) + m_aAimError(1),
                   aToTarget(2) + m_aAimError(2), 0.0f);
  }

  FLOAT3D SamGunPos(void)
  {
    return GetPlacement().pl_PositionVector + SAM_FIREPOS*GetRotationMatrix();
  }

  // fire bullets where the gun points, like the player's guns do
  void SamFireBullets(INDEX ctBullets, FLOAT fDamage, FLOAT fJitter)
  {
    if (m_penEnemy==NULL) {
      return;
    }
    const FLOAT fRange = 300.0f;
    FLOAT3D vGun = SamGunPos();
    CPlacement3D plBullet(vGun, SamAimAngles(vGun, SamTargetPoint()));
    CEntityPointer penBullet = CreateEntity(plBullet, CLASS_BULLET);
    EBulletInit eInit;
    eInit.penOwner = this;
    eInit.fDamage = fDamage*mm_fSamDamage;
    penBullet->Initialize(eInit);
    for (INDEX i=0; i<ctBullets; i++) {
      ((CBullet&)*penBullet).CalcTarget(fRange);
      ((CBullet&)*penBullet).CalcJitterTarget(fJitter*fRange);
      ((CBullet&)*penBullet).m_fBulletSize = 0.1f;
      ((CBullet&)*penBullet).LaunchBullet(i<2, FALSE, TRUE);
    }
    ((CBullet&)*penBullet).DestroyBullet();
  }

  // launch a projectile (rocket, grenade, laser) where the gun points
  void SamLaunch(enum ProjectileType prt, const ANGLE3D &aDirection, FLOAT fSpeed)
  {
    CPlacement3D plProjectile(SamGunPos(), aDirection);
    CEntityPointer penProjectile = CreateEntity(plProjectile, CLASS_PROJECTILE);
    ELaunchProjectile eLaunch;
    eLaunch.penLauncher = this;
    eLaunch.prtType = prt;
    eLaunch.fSpeed = fSpeed;
    penProjectile->Initialize(eLaunch);
  }

  // rockets go where the target will be (leading moving targets, like a good player)
  void SamShootRocket(void)
  {
    if (m_penEnemy==NULL) {
      return;
    }
    FLOAT3D vGun = SamGunPos();
    FLOAT3D vEnemySpeed = FLOAT3D(0.0f, 0.0f, 0.0f);
    if (m_penEnemy->GetPhysicsFlags()&EPF_MOVABLE) {
      vEnemySpeed = ((CMovableEntity&)*m_penEnemy).en_vCurrentTranslationAbsolute;
    }
    FLOAT3D vPredicted = CalculatePredictedPosition(vGun, SamTargetPoint(), 30.0f, vEnemySpeed,
      GetPlacement().pl_PositionVector(2));
    SamLaunch(PRT_ROCKET, SamAimAngles(vGun, vPredicted), 0.0f);
  }

  // grenades fly in an arc: aim higher the further the target is
  void SamShootGrenade(void)
  {
    if (m_penEnemy==NULL) {
      return;
    }
    FLOAT3D vGun = SamGunPos();
    FLOAT fDist = CalcDist(m_penEnemy);
    ANGLE3D aAim = SamAimAngles(vGun, SamTargetPoint());
    aAim(2) += Clamp(fDist*0.6f, 5.0f, 30.0f);
    SamLaunch(PRT_GRENADE, aAim, Clamp(fDist*0.9f+8.0f, 15.0f, 40.0f));
  }

  void SamShootLaser(void)
  {
    if (m_penEnemy==NULL) {
      return;
    }
    FLOAT3D vGun = SamGunPos();
    SamLaunch(PRT_LASER_RAY, SamAimAngles(vGun, SamTargetPoint()), 0.0f);
  }

  // close attack check: only look left/right, not up/down, so Sam also shoots
  // flying enemies that are close above him (they were "invisible" to him before)
  BOOL CanHitEnemy(CEntity *penTarget, FLOAT fCosAngle)
  {
    if (IsInPlaneFrustum(penTarget, fCosAngle)) {
      return IsVisibleCheckAll(penTarget);
    }
    return FALSE;
  }

  void SamDrawAnim(void)
  {
    if (m_iSamWeapon==MSW_SHOTGUN || m_iSamWeapon==MSW_TOMMYGUN || m_iSamWeapon==MSW_LASER) {
      SamBodyAnim(BODY_ANIM_SHOTGUN_DRAW, 0);
    } else {
      SamBodyAnim(BODY_ANIM_MINIGUN_DRAW, 0);
    }
  }

  // ---------- choosing weapons like a player ----------

  // can this weapon be used against the current target at this distance?
  BOOL SamWeaponFits(INDEX iWeapon, FLOAT fDist)
  {
    if (iWeapon<=MSW_NONE || iWeapon>MSW_LASER) {
      return FALSE;
    }
    const SamWeaponInfo &swi = _aswiSamWeapons[iWeapon];
    if (fDist<swi.swi_fMinDist || fDist>swi.swi_fMaxDist) {
      return FALSE;
    }
    // grenades are useless against flying enemies
    if (iWeapon==MSW_GRENADELAUNCHER && m_penEnemy!=NULL
     && !(m_penEnemy->GetPhysicsFlags()&EPF_TRANSLATEDBYGRAVITY)) {
      return FALSE;
    }
    return TRUE;
  }

  // keep the current weapon for a while if it still fits, otherwise pick one by liking
  INDEX SamChooseWeapon(FLOAT fDist)
  {
    const FLOAT tmNow = _pTimer->CurrentTick();
    // something right in your face: shotgun, every player does that
    if (fDist<5.0f) {
      return MSW_SHOTGUN;
    }
    if (SamWeaponFits(m_iSamWeapon, fDist) && tmNow<m_tmWeaponSince+m_tmWeaponKeep) {
      return m_iSamWeapon;
    }
    // weighted random choice among the weapons that fit
    FLOAT fTotal = 0.0f;
    INDEX iWeapon;
    for (iWeapon=MSW_SHOTGUN; iWeapon<=MSW_LASER; iWeapon++) {
      if (SamWeaponFits(iWeapon, fDist)) {
        fTotal += _aswiSamWeapons[iWeapon].swi_fLike;
      }
    }
    if (fTotal<=0.0f) {
      return MSW_MINIGUN;
    }
    FLOAT fPick = FRnd()*fTotal;
    for (iWeapon=MSW_SHOTGUN; iWeapon<=MSW_LASER; iWeapon++) {
      if (SamWeaponFits(iWeapon, fDist)) {
        fPick -= _aswiSamWeapons[iWeapon].swi_fLike;
        if (fPick<=0.0f) {
          return iWeapon;
        }
      }
    }
    return MSW_MINIGUN;
  }

  // Sam never stops to play a "hurt" animation (that froze him when many enemies hit him)
  void ReceiveDamage(CEntity *penInflictor, enum DamageType dmtType,
    FLOAT fDamageAmmount, const FLOAT3D &vHitPoint, const FLOAT3D &vDirection)
  {
    CEnemyBase::ReceiveDamage(penInflictor, dmtType, fDamageAmmount, vHitPoint, vDirection);
    m_fDamageConfused = 100000.0f;
  };

  INDEX AnimForDamage(FLOAT fDamage) {
    WoundSound();
    StartModelAnim(PLAYER_ANIM_STAND, 0);
    return PLAYER_ANIM_STAND;
  };

  // death
  INDEX AnimForDeath(void) {
    INDEX iAnim;
    FLOAT3D vFront;
    GetHeadingDirection(0, vFront);
    FLOAT fDamageDir = m_vDamage%vFront;
    if (fDamageDir<0) {
      iAnim = PLAYER_ANIM_DEATH_BACK;
      SamBodyAnim(BODY_ANIM_DEATH_BACK, 0);
    } else {
      iAnim = PLAYER_ANIM_DEATH_FORWARD;
      SamBodyAnim(BODY_ANIM_DEATH_FORWARD, 0);
    }
    StartModelAnim(iAnim, 0);
    m_soWeapon.Stop();
    return iAnim;
  };

  void DeathNotify(void) {
    ChangeCollisionBoxIndexWhenPossible(PLAYER_COLLISION_BOX_SWIMSMALL);
    en_fDensity = 500.0f;
  };

  // legs animations
  void StandingAnim(void) {
    StartModelAnim(PLAYER_ANIM_STAND, AOF_LOOPING|AOF_NORESTART);
  };
  void RunningAnim(void) {
    StartModelAnim(PLAYER_ANIM_RUN, AOF_LOOPING|AOF_NORESTART);
  };
  void WalkingAnim(void) {
    StartModelAnim(PLAYER_ANIM_NORMALWALK, AOF_LOOPING|AOF_NORESTART);
  };
  void RotatingAnim(void) {
    StartModelAnim(PLAYER_ANIM_STAND, AOF_LOOPING|AOF_NORESTART);
  };

  // sounds
  void IdleSound(void) {};
  void SightSound(void) {};
  void WoundSound(void) {
    PlaySound(m_soSound, SOUND_WOUND, SOF_3D);
  };
  void DeathSound(void) {
    PlaySound(m_soSound, SOUND_DEATH, SOF_3D);
  };

  void EnemyPostInit(void)
  {
    m_soWeapon.Set3DParameters(100.0f, 20.0f, 1.0f, 1.0f);
  };

  // health slowly comes back, like picking up small health items
  void PostMoving(void)
  {
    CEnemyBase::PostMoving();
    if ((GetFlags()&ENF_ALIVE) && GetHealth()<m_fMaxHealth && mm_fSamRegen>0) {
      SetHealth(Min(GetHealth()+mm_fSamRegen*_pTimer->TickQuantum, m_fMaxHealth));
    }
  }

procedures:
/************************************************************
 *                A T T A C K   E N E M Y                   *
 ************************************************************/
  // enemy is close: the monster code calls this "hit", Sam fights the same way
  Hit(EVoid) : CEnemyBase::Hit {
    autocall SamAttack() EEnd;
    return EReturn();
  };

  Fire(EVoid) : CEnemyBase::Fire {
    autocall SamAttack() EEnd;
    return EReturn();
  };

  // one attack: maybe switch weapon, turn to the target, fire a burst
  SamAttack(EVoid) {
    if (!IsValidForEnemy(m_penEnemy)) {
      return EEnd();
    }
    m_fSamDist = CalcDist(m_penEnemy);

    // switch weapons like a player: takes a moment
    m_iShot = SamChooseWeapon(m_fSamDist);
    if (m_iShot!=m_iSamWeapon) {
      SamSetWeapon(m_iShot);
      m_tmWeaponSince = _pTimer->CurrentTick();
      m_tmWeaponKeep = 4.0f + FRnd()*5.0f;
      SamDrawAnim();
      m_iShot = 0;
      while (m_iShot<6) {
        SamCombatMovement(_pTimer->TickQuantum);
        m_iShot++;
        autowait(0.05f);
      }
    }

    // turn towards the target first (up to half a second)
    m_iShot = 0;
    while (m_iShot<10 && IsValidForEnemy(m_penEnemy) && !SamCanShoot()) {
      SamCombatMovement(_pTimer->TickQuantum);
      m_iShot++;
      autowait(0.05f);
    }
    if (!SamCanShoot()) {
      return EEnd();
    }

    if (m_iSamWeapon==MSW_SHOTGUN) {
      autocall SamShotgun() EEnd;
    }
    if (m_iSamWeapon==MSW_MINIGUN) {
      autocall SamMinigun() EEnd;
    }
    if (m_iSamWeapon==MSW_ROCKETLAUNCHER) {
      autocall SamRockets() EEnd;
    }
    if (m_iSamWeapon==MSW_TOMMYGUN) {
      autocall SamTommygun() EEnd;
    }
    if (m_iSamWeapon==MSW_GRENADELAUNCHER) {
      autocall SamGrenades() EEnd;
    }
    if (m_iSamWeapon==MSW_LASER) {
      autocall SamLaser() EEnd;
    }

    // every few bursts a short breather, like a real player looking around
    m_ctBursts++;
    if (m_ctBursts>=3+IRnd()%3) {
      m_ctBursts = 0;
      m_iShot = 0;
      while (m_iShot<6+IRnd()%6) {
        SamCombatMovement(_pTimer->TickQuantum);
        m_iShot++;
        autowait(0.05f);
      }
    }
    return EEnd();
  };

  // double shotgun: one blast, then a second to reload
  SamShotgun(EVoid) {
    SamCombatMovement(_pTimer->TickQuantum);
    SamBodyAnim(BODY_ANIM_SHOTGUN_FIRELONG, 0);
    PlaySound(m_soWeapon, SOUND_DS_FIRE, SOF_3D);
    SamFireBullets(14, 7.0f, 0.08f);
    m_iShot = 0;
    while (m_iShot<20 && IsValidForEnemy(m_penEnemy)) {
      SamCombatMovement(_pTimer->TickQuantum);
      m_iShot++;
      autowait(0.05f);
    }
    SamBodyAnim(BODY_ANIM_SHOTGUN_STAND, AOF_LOOPING);
    return EEnd();
  };

  // minigun: a burst while strafing
  SamMinigun(EVoid) {
    SamBodyAnim(BODY_ANIM_MINIGUN_FIRELONG, AOF_LOOPING);
    PlaySound(m_soWeapon, SOUND_MG_FIRE, SOF_3D|SOF_LOOP);
    m_iShot = 0;
    while (m_iShot<14+IRnd()%8 && IsValidForEnemy(m_penEnemy)) {
      SamCombatMovement(_pTimer->TickQuantum);
      if (SamCanShoot()) {
        SamFireBullets(1, 10.0f, 0.02f);
      }
      m_iShot++;
      autowait(0.05f);
    }
    m_soWeapon.Stop();
    SamBodyAnim(BODY_ANIM_MINIGUN_STAND, AOF_LOOPING);
    return EEnd();
  };

  // tommygun: slower, more accurate shots
  SamTommygun(EVoid) {
    m_iShot = 0;
    while (m_iShot<16 && IsValidForEnemy(m_penEnemy)) {
      SamCombatMovement(_pTimer->TickQuantum);
      if ((m_iShot%2)==0 && SamCanShoot()) {
        SamBodyAnim(BODY_ANIM_SHOTGUN_FIRESHORT, 0);
        PlaySound(m_soWeapon, SOUND_TG_FIRE, SOF_3D);
        SamFireBullets(1, 10.0f, 0.01f);
      }
      m_iShot++;
      autowait(0.05f);
    }
    SamBodyAnim(BODY_ANIM_SHOTGUN_STAND, AOF_LOOPING);
    return EEnd();
  };

  // rockets: two, half a second apart
  SamRockets(EVoid) {
    m_iShot = 0;
    while (m_iShot<20 && IsValidForEnemy(m_penEnemy)) {
      SamCombatMovement(_pTimer->TickQuantum);
      if ((m_iShot==0 || m_iShot==10) && SamCanShoot()) {
        SamBodyAnim(BODY_ANIM_MINIGUN_FIRESHORT, 0);
        SamShootRocket();
        PlaySound(m_soWeapon, SOUND_RL_FIRE, SOF_3D);
      }
      m_iShot++;
      autowait(0.05f);
    }
    SamBodyAnim(BODY_ANIM_MINIGUN_STAND, AOF_LOOPING);
    return EEnd();
  };

  // grenades: two lobbed grenades
  SamGrenades(EVoid) {
    m_iShot = 0;
    while (m_iShot<24 && IsValidForEnemy(m_penEnemy)) {
      SamCombatMovement(_pTimer->TickQuantum);
      if ((m_iShot==0 || m_iShot==12) && SamCanShoot()) {
        SamBodyAnim(BODY_ANIM_MINIGUN_FIRESHORT, 0);
        SamShootGrenade();
        PlaySound(m_soWeapon, SOUND_GL_FIRE, SOF_3D);
      }
      m_iShot++;
      autowait(0.05f);
    }
    SamBodyAnim(BODY_ANIM_MINIGUN_STAND, AOF_LOOPING);
    return EEnd();
  };

  // laser: a quick series of bolts
  SamLaser(EVoid) {
    m_iShot = 0;
    while (m_iShot<16 && IsValidForEnemy(m_penEnemy)) {
      SamCombatMovement(_pTimer->TickQuantum);
      if ((m_iShot%2)==0 && SamCanShoot()) {
        SamBodyAnim(BODY_ANIM_SHOTGUN_FIRESHORT, 0);
        SamShootLaser();
        PlaySound(m_soWeapon, SOUND_LS_FIRE, SOF_3D);
      }
      m_iShot++;
      autowait(0.05f);
    }
    SamBodyAnim(BODY_ANIM_SHOTGUN_STAND, AOF_LOOPING);
    return EEnd();
  };

/************************************************************
 *                       M  A  I  N                         *
 ************************************************************/
  Main(EVoid) {
    // declare yourself as a model
    InitAsModel();
    SetPhysicsFlags(EPF_MODEL_WALKING|EPF_HASLUNGS);
    SetCollisionFlags(ECF_MODEL);
    SetFlags(GetFlags()|ENF_ALIVE);
    en_tmMaxHoldBreath = 30.0f;
    en_fDensity = 1000.0f;

    // look like Serious Sam
    CTString strDummy;
    SetPlayerAppearance(GetModelObject(), NULL, strDummy, /*bPreview=*/FALSE);
    ModelChangeNotify();

    // moves like a player
    m_fWalkSpeed = 5.0f;
    m_aWalkRotateSpeed = AngleDeg(720.0f);
    m_fAttackRunSpeed = 9.0f;
    m_aAttackRotateSpeed = AngleDeg(720.0f);
    m_fCloseRunSpeed = 9.0f;
    m_aCloseRotateSpeed = AngleDeg(720.0f);

    // fights like a player
    m_fAttackDistance = 120.0f;
    m_fCloseDistance = 12.0f;
    m_fStopDistance = 7.0f;
    m_fAttackFireTime = 0.7f;
    m_fCloseFireTime = 0.5f;
    m_fIgnoreRange = 250.0f;
    m_fSenseRange = 40.0f;
    m_fViewAngle = 360.0f;
    m_tmGiveUp = 30.0f;
    m_tmReflexMin = 0.1f;       // a person needs a moment to react
    m_tmReflexMax = 0.3f;

    // health
    m_fMaxHealth = ClampDn(mm_fSamHealth, 1.0f);
    SetHealth(m_fMaxHealth);
    m_fDamageWounded = 100000.0f;   // practically never flinches
    m_fBlowUpAmount = 1000.0f;
    m_fBodyParts = 4;
    m_iScore = 0;

    StandingAnim();
    SamSetWeapon(MSW_MINIGUN);

    // continue behavior in base class
    jump CEnemyBase::MainLoop();
  };
};

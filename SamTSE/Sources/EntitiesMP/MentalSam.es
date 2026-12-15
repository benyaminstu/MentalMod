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
};

%{
// Sam settings, changeable in the console
FLOAT mm_fSamHealth = 300.0f;   // mm_samhealth
FLOAT mm_fSamRegen  = 2.0f;     // mm_samregen  (health per second)
FLOAT mm_fSamDamage = 1.0f;     // mm_samdamage (multiplier for Sam's weapons)

// info structure
static EntityInfo eiMentalSam = {
  EIBT_FLESH, 100.0f,
  0.0f, 1.7f, 0.0f,     // source (eyes)
  0.0f, 1.0f, 0.0f,     // target (body)
};

// where the weapon fires from, relative to Sam
#define SAM_FIREPOS FLOAT3D(0.25f, 1.35f, -0.6f)

void CMentalSam_OnInitClass(void)
{
  _pShell->DeclareSymbol("persistent user FLOAT mm_samhealth;", (void *) &mm_fSamHealth);
  _pShell->DeclareSymbol("persistent user FLOAT mm_samregen;",  (void *) &mm_fSamRegen);
  _pShell->DeclareSymbol("persistent user FLOAT mm_samdamage;", (void *) &mm_fSamDamage);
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

// sounds
 50 sound   SOUND_DS_FIRE         "Models\\Weapons\\DoubleShotgun\\Sounds\\Fire.wav",
 51 sound   SOUND_MG_FIRE         "Models\\Weapons\\MiniGun\\Sounds\\Fire.wav",
 52 sound   SOUND_RL_FIRE         "Models\\Weapons\\RocketLauncher\\Sounds\\_Fire.wav",
 53 sound   SOUND_WOUND           "Sounds\\Player\\WoundStrong.wav",
 54 sound   SOUND_DEATH           "Sounds\\Player\\Death.wav",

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
    }
    m_iSamWeapon = (MentalSamWeapon) iWeapon;
  }

  // turn towards the target (for one tick)
  void SamFaceEnemy(void)
  {
    if (m_penEnemy==NULL) {
      return;
    }
    FLOAT3D vDir = m_penEnemy->GetPlacement().pl_PositionVector-GetPlacement().pl_PositionVector;
    vDir.SafeNormalize();
    ANGLE aRelative = GetRelativeHeading(vDir);
    SetDesiredRotation(ANGLE3D(Clamp(aRelative/_pTimer->TickQuantum, -900.0f, 900.0f), 0, 0));
  }

  // fire bullets at the target, like the player's guns do
  void SamFireBullets(INDEX ctBullets, FLOAT fDamage, FLOAT fJitter)
  {
    if (m_penEnemy==NULL) {
      return;
    }
    const FLOAT fRange = 300.0f;
    FLOAT3D vGun = GetPlacement().pl_PositionVector + SAM_FIREPOS*GetRotationMatrix();
    CPlacement3D plBullet(vGun, GetPlacement().pl_OrientationAngle);
    CEntityPointer penBullet = CreateEntity(plBullet, CLASS_BULLET);
    EBulletInit eInit;
    eInit.penOwner = this;
    eInit.fDamage = fDamage*mm_fSamDamage;
    penBullet->Initialize(eInit);
    for (INDEX i=0; i<ctBullets; i++) {
      ((CBullet&)*penBullet).CalcTarget(m_penEnemy, fRange);
      ((CBullet&)*penBullet).CalcJitterTarget(fJitter*fRange);
      ((CBullet&)*penBullet).m_fBulletSize = 0.1f;
      ((CBullet&)*penBullet).LaunchBullet(i<2, FALSE, TRUE);
    }
    ((CBullet&)*penBullet).DestroyBullet();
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
  // pick a weapon by distance, like a player would
  Fire(EVoid) : CEnemyBase::Fire {
    if (m_penEnemy==NULL) {
      return EReturn();
    }
    m_fSamDist = CalcDist(m_penEnemy);
    if (m_fSamDist<12.0f) {
      autocall SamShotgun() EEnd;
      return EReturn();
    }
    if (m_fSamDist<45.0f) {
      autocall SamMinigun() EEnd;
      return EReturn();
    }
    autocall SamRockets() EEnd;
    return EReturn();
  };

  // close range: double shotgun, then step back
  SamShotgun(EVoid) {
    if (m_iSamWeapon!=MSW_SHOTGUN) {
      SamSetWeapon(MSW_SHOTGUN);
      SamBodyAnim(BODY_ANIM_SHOTGUN_DRAW, 0);
      autowait(0.25f);
    }
    SamFaceEnemy();
    autowait(_pTimer->TickQuantum);
    SetDesiredRotation(ANGLE3D(0, 0, 0));

    SamBodyAnim(BODY_ANIM_SHOTGUN_FIRELONG, 0);
    PlaySound(m_soWeapon, SOUND_DS_FIRE, SOF_3D);
    SamFireBullets(14, 10.0f, 0.06f);

    // back off while reloading
    SetDesiredTranslation(FLOAT3D(0.0f, 0.0f, 5.0f));
    StartModelAnim(PLAYER_ANIM_BACKPEDALRUN, AOF_LOOPING|AOF_NORESTART);
    autowait(0.6f);
    SetDesiredTranslation(FLOAT3D(0.0f, 0.0f, 0.0f));
    StandingAnim();
    SamBodyAnim(BODY_ANIM_SHOTGUN_STAND, AOF_LOOPING);
    return EEnd();
  };

  // middle range: minigun burst while strafing
  SamMinigun(EVoid) {
    if (m_iSamWeapon!=MSW_MINIGUN) {
      SamSetWeapon(MSW_MINIGUN);
      SamBodyAnim(BODY_ANIM_MINIGUN_DRAW, 0);
      autowait(0.3f);
    }
    // strafe to the other side than last time
    m_fStrafe = -m_fStrafe;
    SetDesiredTranslation(FLOAT3D(m_fStrafe*5.0f, 0.0f, 0.0f));
    StartModelAnim(PLAYER_ANIM_RUN, AOF_LOOPING|AOF_NORESTART);
    SamBodyAnim(BODY_ANIM_MINIGUN_FIRELONG, AOF_LOOPING);
    PlaySound(m_soWeapon, SOUND_MG_FIRE, SOF_3D|SOF_LOOP);

    m_iShot = 0;
    while (m_iShot<16 && IsValidForEnemy(m_penEnemy)) {
      SamFaceEnemy();
      SamFireBullets(1, 10.0f, 0.015f);
      m_iShot++;
      autowait(0.05f);
    }

    m_soWeapon.Stop();
    SetDesiredTranslation(FLOAT3D(0.0f, 0.0f, 0.0f));
    SetDesiredRotation(ANGLE3D(0, 0, 0));
    StandingAnim();
    SamBodyAnim(BODY_ANIM_MINIGUN_STAND, AOF_LOOPING);
    return EEnd();
  };

  // long range: rockets
  SamRockets(EVoid) {
    if (m_iSamWeapon!=MSW_ROCKETLAUNCHER) {
      SamSetWeapon(MSW_ROCKETLAUNCHER);
      SamBodyAnim(BODY_ANIM_MINIGUN_DRAW, 0);
      autowait(0.3f);
    }
    SamFaceEnemy();
    autowait(_pTimer->TickQuantum);
    SetDesiredRotation(ANGLE3D(0, 0, 0));

    m_iShot = 0;
    while (m_iShot<2 && IsValidForEnemy(m_penEnemy)) {
      SamBodyAnim(BODY_ANIM_MINIGUN_FIRESHORT, 0);
      ShootProjectile(PRT_ROCKET, SAM_FIREPOS, ANGLE3D(0, 0, 0));
      PlaySound(m_soWeapon, SOUND_RL_FIRE, SOF_3D);
      m_iShot++;
      autowait(0.5f);
    }
    SamBodyAnim(BODY_ANIM_MINIGUN_STAND, AOF_LOOPING);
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
    m_tmReflexMin = 0.0f;       // reacts instantly, no "surprised" pause
    m_tmReflexMax = 0.0f;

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

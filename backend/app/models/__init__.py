"""Import every model so SQLAlchemy metadata (and Alembic autogenerate) sees all tables."""
from app.models.content import (  # noqa: F401
    BookPage,
    EducationalBook,
    EducationalGame,
    EducationalVideo,
    Grade,
    InteractiveActivity,
    LabExperiment,
    LearningContent,
    LearningSkill,
    Lesson,
    Question,
    Subject,
    VirtualLab,
)
from app.models.learning import (  # noqa: F401
    AdaptiveLearningPath,
    AdaptivePathStep,
    AdminActivityLog,
    AssessmentResult,
    GameResult,
    LabResult,
    LearningFeedback,
    LearningPassport,
    LearningRecommendation,
    LessonProgress,
    MentorMessage,
    PassportAchievement,
    StudentAnswer,
    StudentSkillProgress,
    SystemSetting,
)
from app.models.users import AdminRecoveryCode, Avatar, AvatarAuthentication, RevokedToken, StudentProfile, User  # noqa: F401
from app.models.recitation import MemorizationProgress, RecitationAttempt, RecitationItem  # noqa: F401
from app.models.support import (  # noqa: F401
    JournalEntry,
    PlacementResult,
    ReadingCheck,
    ReadingPassage,
    SafeguardAlert,
    WellbeingCheckin,
)
from app.models.literacy import LevelAssessment, Story, StoryRead  # noqa: F401
from app.models.devices import DeviceStatus  # noqa: F401

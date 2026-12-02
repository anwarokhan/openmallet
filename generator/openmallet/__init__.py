"""OpenMallet: parametric, perforated mallet-finger splint generator."""
from .params import SplintParams, preset, original_fit, showcase, validate, FINGER_TYPES, LIMITS
from .generate import generate, build_parts

__all__ = ["SplintParams", "preset", "original_fit", "validate", "generate", "build_parts",
           "FINGER_TYPES", "LIMITS"]
__version__ = "0.1.0"

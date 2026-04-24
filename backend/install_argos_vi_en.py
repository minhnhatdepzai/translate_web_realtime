"""
Helper script to download and install the Vietnamese→English translation
package for Argos Translate.

Run this script once after setting up your Python environment. It
downloads the appropriate package from the Argos repository index and
installs it so that the ``/translate-text`` endpoint can work offline.

Usage::

    python install_argos_vi_en.py

You can adapt this script to install additional language pairs by
adjusting the ``from_code`` and ``to_code`` filters.
"""

import argostranslate.package
from argostranslate import package as argos_package


def main() -> None:
    # Refresh the package index
    argos_package.update_package_index()
    packages = argos_package.get_available_packages()
    for p in packages:
        if p.from_code == "vi" and p.to_code == "en":
            print(f"Downloading and installing Argos package: {p}")
            path = p.download()
            argos_package.install_from_path(path)
            print("Installation complete!")
            break
    else:
        print("No vi→en package found in Argos index. Please update your index or check the language codes.")


if __name__ == "__main__":
    main()
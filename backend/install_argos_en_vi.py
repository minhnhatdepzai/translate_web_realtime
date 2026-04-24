import argostranslate.package
from argostranslate import package as argos_package


def main() -> None:
    argos_package.update_package_index()
    packages = argos_package.get_available_packages()

    for p in packages:
        if p.from_code == "en" and p.to_code == "vi":
            print(f"Downloading and installing Argos package: {p}")
            path = p.download()
            argos_package.install_from_path(path)
            print("Installation complete!")
            break
    else:
        print("No en->vi package found in Argos index.")


if __name__ == "__main__":
    main()